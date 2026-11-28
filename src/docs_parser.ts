import { SymbolKind } from "vscode";
import { extSettings } from "./settings";

const DESC_FALLBACK = "(Undocumented)";

export class DocsParser {

    // Trim whitespace at start of each line and handle new lines.
    private _cleanBBCodeWhitespace(bbcode: string) {
        let inCodeBlock = false;
        let baseWsLen = -1;
        return bbcode.split("\n").map((ln, i) => {
            const found = ln.includes(inCodeBlock ? "[\\codeblock]" : "[codeblock]");
            if (found) {
                inCodeBlock = !inCodeBlock;
            }
            // find base whitespace length
            else if (baseWsLen === -1) {
                if (i === 0) {
                    ln = ln.trimStart();
                }
                else {
                    const firstNonWs = /\S/.exec(ln)?.[0];
                    baseWsLen = firstNonWs ? ln.indexOf(firstNonWs) : -1;
                }
            }
            if (baseWsLen > 0) {
                ln = ln.substring(baseWsLen);
            }
            return ln + (inCodeBlock ? "\n" : "\n\n");
        }).join("");
    }

    constructor(public getValidClassnames: () => string[]) { }

    asMarkdown(classname: string, bbcode: string, membername?: string, fallback: string = "(No description)"): string {

        bbcode = this._cleanBBCodeWhitespace(bbcode);
        bbcode = bbcode.replace(/\[\/?b\]/g, "**");
        bbcode = bbcode.replace(/\[\/?i\]/g, "*");
        bbcode = bbcode.replace(/\[\/?u\]/g, "__");
        bbcode = bbcode.replace(/\[\/?s\]/g, "~~");
        bbcode = bbcode.replace(/\[url="?(.+?)"?\](.+?)\[\/url\]/g, "[$2]($1)");
        bbcode = bbcode.replace(/\[\/?(code|kbd)\]/g, "`");
        bbcode = bbcode.replace(/\[\/?codeblock\]/g, "```");
        // TODO: allow choosing to show only gdscript or only c# docs
        bbcode = bbcode.replace(/\[codeblocks\].+?\[\/codeblocks\]/g, "");
        // TODO some more BBCode tags are missing

        bbcode = bbcode.replace(/\[(constant|signal|method|param|enum|member) (.+?)\]/g, (_, kind, name) => {
            if (kind === 'param') {
                // Can't link to parameters in VSCode.
                if (membername) {
                    // Link to method instead.
                    return this.linkMember(classname, membername, SymbolKind.Method, name);
                } else {
                    // Fallback to the class I guess? This case shouldn't really happen.
                    return this.linkClass(classname, name);
                }
            } else if (kind === 'signal') {
                // Let's just link to bind methods.
                return this.linkMember(classname, '_bind_methods', SymbolKind.Method, name);
            } else {
                // Try finding a named constant/method/enum/member.
                let symbolKind = SymbolKind.Method;
                if (kind === 'constant') {
                    symbolKind = SymbolKind.Constant;
                } else if (kind === 'enum') {
                    symbolKind = SymbolKind.Enum;
                } else if (kind === 'member') {
                    // TODO: how to lookup properties?
                    symbolKind = SymbolKind.Property;
                }
                return this.linkMember(classname, name, symbolKind);
            }
        });

        bbcode = bbcode.replace(/\[(.+?)\]/g, (match, classname) => {
            if (this.getValidClassnames().includes(classname)) {
                return this.linkClass(classname);
            } else {
                // Treat as an unknown BBCode tag.
                return match;
            }
        });

        return bbcode ?? fallback;
    }


    linkMember(ownerClass: string, linkTarget: string, targetKind: SymbolKind, linkText?: string): string {
        if (linkTarget.startsWith('(') && linkTarget.endsWith(')')) {
            // Not a valid link.
            return linkTarget;
        }

        let symbol = linkTarget;
        if (!symbol.includes('.')) {
            // Points to the same class as owner.
            symbol = `${ownerClass}::${symbol}`;
        } else {
            // Points to another class.
            symbol = symbol.replace(/\./g, '::');
        }

        const args = { classname: ownerClass, symbol, kind: targetKind };
        const argString = encodeURIComponent(JSON.stringify(args));
        return `[${linkText ?? linkTarget}](command:godot-hover-docs.followLink?${argString})`;
    }

    linkClass(classname: string, linkText?: string): string {
        if (classname.startsWith('(') && classname.endsWith(')')) {
            // Not a valid class.
            return classname;
        }

        const args = { classname, symbol: `${classname}::${classname}`, kind: SymbolKind.Class };
        const argString = encodeURIComponent(JSON.stringify(args));
        return `[${linkText ?? classname}](command:godot-hover-docs.followLink?${argString})`;
    }

    code(text: string): string {
        return `\`${text}\``;
    }

    getClassDescription(classname: string, xml: any): string {
        return this.asMarkdown(classname, extSettings.isVerbose() ? xml.class.description : xml.class.brief_description);
    }

    getMethodDescription(classname: string, xml: any, methodname: string): string {
        if (classname === methodname) {
            // It's a constructor, show class description.
            return this.getClassDescription(classname, xml);
        }

        for (const method of xml.class.methods?.method ?? []) {
            if (method.name === methodname) {
                let desc = method.deprecated ? `**Deprecated:** ${this.asMarkdown(classname, method.deprecated)}` : "";
                if (method.experimental) {
                    desc += `**Experimental**`;
                }
                return desc + "\n\n" + this.asMarkdown(classname, method.description, methodname);
            }
        }

        // Check getter/setter of property
        let match = "";
        for (const property of xml.class.members?.member ?? []) {
            if (property.setter === methodname) {
                match = "Setter for ";
            } else if (property.getter === methodname) {
                match = "Getter for ";
            }

            if (match !== "") {
                return match + this.linkMember(classname, property.name || "(unnamed)", SymbolKind.Property) +
                    "\n\n" + this.asMarkdown(classname, property.elementText, property.name);
            }
        }

        return DESC_FALLBACK;
    }

    getPropertyDescription(classname: string, xml: any, propertyname: string): string {
        for (const property of xml.class.members?.member ?? []) {
            if (property.name === propertyname) {
                const desc = property.default ? `**Default value:** ${this.code(property.default)}\n\n` : "";
                return desc + this.asMarkdown(classname, property.elementText, propertyname);
            }
        }

        // Find a getter/setter method
        let match = "";
        for (const method of xml.class.methods?.method ?? []) {
            if (method.name === "get_" + propertyname || method.name === "is_" + propertyname || method.name === "has_" + propertyname) {
                match = "Has getter ";
            } else if (method.name === "set_" + propertyname) {
                match = "Has setter ";
            }

            if (match) {
                return match + this.linkMember(classname, method.name || "(unnamed)", SymbolKind.Method) +
                    "\n\n" + this.asMarkdown(classname, method.description, method.name);
            }
        }

        return DESC_FALLBACK;
    }

    getConstantDescription(classname: string, xml: any, constantname: string): string {
        for (const constant of xml.class.constants?.constant ?? []) {
            if (constant.name === constantname) {
                if (constant.name === constantname) {
                    const desc = constant.enum ? `Enum: ${this.code(constant.enum)}\n\n` : "";
                    return desc + this.asMarkdown(classname, constant.elementText, constant);
                }
            }
        }

        return DESC_FALLBACK;
    }
}
