import { gitlabAPIAll } from './api.js';

// Resolves the `value` of a CONFIG.options entry: a plain string, an array
// (rendered as a dropdown) or a "function:name(args)" call.

// Functions referenced via the "function:name(args)" syntax.
// Each returns an array of strings used to populate a dropdown.
const optionValueFunctions = {
    async getBranchNames(projectPath) {
        const branches = await gitlabAPIAll(`/projects/${encodeURIComponent(projectPath)}/repository/branches`);
        return branches.map(b => b.name);
    },
    async getPipelineSources() {
        return [
            "merge_request_event",
            "push",
            "parent_pipeline",
            "pipeline",
            "trigger",
            "schedule",
            "web",
        ]
    }
};

// Returns { options: [...] } for dropdowns or { value: '...' } for plain text.
export async function resolveOptionValue(value) {
    if (Array.isArray(value)) {
        return { options: value };
    }
    if (typeof value === 'string' && value.startsWith('function:')) {
        const parsed = parseFunctionCall(value);
        if (!parsed) throw new Error(`Invalid function syntax: ${value}`);
        const fn = optionValueFunctions[parsed.fnName];
        if (!fn) throw new Error(`Unknown function: ${parsed.fnName}`);
        const result = await fn(...parsed.args);
        if (!Array.isArray(result)) throw new Error(`${parsed.fnName} did not return an array`);
        return { options: result };
    }
    return { value: String(value) };
}

export function parseFunctionCall(str) {
    const match = str.match(/^function:(\w+)\((.*)\)$/);
    if (!match) return null;
    const argsStr = match[2].trim();
    const args = argsStr === ''
        ? []
        : (argsStr.match(/'[^']*'|"[^"]*"|[^,]+/g) || []).map(s => {
            s = s.trim();
            if ((s.startsWith("'") && s.endsWith("'")) || (s.startsWith('"') && s.endsWith('"'))) {
                return s.slice(1, -1);
            }
            return s;
        });
    return { fnName: match[1], args };
}
