// StaffScout uses line-ending semicolons between statements and untagged
// dollar quotes for function bodies. Keep internal semicolons in the body.
export function schemaStatements(schema) {
  const statements = [];
  let current = "";
  let inBody = false;
  for (const line of schema.split(/\r?\n/)) {
    if (!inBody && /^\s*--/.test(line)) continue;
    current += line + "\n";
    if ((line.match(/\$\$/g) ?? []).length % 2) inBody = !inBody;
    if (!inBody && /;\s*(?:--.*)?$/.test(line)) {
      statements.push(current.trim());
      current = "";
    }
  }
  if (inBody || current.trim()) throw new Error("Unterminated schema statement");
  return statements;
}
