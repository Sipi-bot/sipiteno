// Duplicate-key detecting JSON parser.
// JSON.parse silently keeps the last value for duplicate keys. This parser
// rejects any object that defines the same key twice, at every nesting level.
// Keys are compared after decoding escapes. The same key in different objects is fine.
export function parseJsonNoDuplicates(source) {
  if (typeof source !== "string") throw new SyntaxError("JSON input must be a string");
  const parsed = JSON.parse(source);
  const stack = [];
  const tokens = /"(?:\\[\s\S]|[^"\\])*"|[{}\[\],:]/g;
  let match;
  while ((match = tokens.exec(source)) !== null) {
    const token = match[0];
    if (token === "{") {
      stack.push({ keys: new Set(), expectKey: true });
    } else if (token === "[") {
      stack.push(null);
    } else if (token === "}" || token === "]") {
      stack.pop();
    } else {
      const top = stack[stack.length - 1];
      if (!top) continue;
      if (token === ",") top.expectKey = true;
      else if (token === ":") top.expectKey = false;
      else if (token.startsWith('"') && top.expectKey) {
        const key = JSON.parse(token);
        if (top.keys.has(key)) {
          throw new SyntaxError("duplicate key " + JSON.stringify(key) + " in evidence JSON");
        }
        top.keys.add(key);
        top.expectKey = false;
      }
    }
  }
  return parsed;
}
