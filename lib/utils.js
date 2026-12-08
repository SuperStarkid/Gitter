export const languages = {
  Python: "py", Java: "java", JavaScript: "js", TypeScript: "ts",
  "C++": "cpp", C: "c", "C#": "cs", Go: "go", Rust: "rs", Kotlin: "kt"
};

export function solutionPath(title, language) {
  const extension = Object.hasOwn(languages, language) && languages[language];
  const slug = title.normalize("NFKD").replace(/\p{Mark}/gu, "").toLowerCase()
    .replace(/[^\p{Letter}\p{Number}]+/gu, "-").replace(/^-|-$/g, "");
  const filename = Array.from(slug).slice(0, 60).join("").replace(/-$/, "");
  if (!filename || !extension) throw new Error("Enter a title and select a supported language.");
  return `${language}/${filename}.${extension}`;
}

export function encodeCode(code) {
  const bytes = new TextEncoder().encode(code);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function portalLanguage(value) {
  const normalized = value.trim().toLowerCase();
  if (/^(python|python3|python 3|pypy)\b/.test(normalized)) return "Python";
  if (/^java(?:\s|$)/.test(normalized)) return "Java";
  if (/^(c\+\+|gnu\+\+|g\+\+)/.test(normalized)) return "C++";
  return Object.keys(languages).find(language => language.toLowerCase() === normalized) || "";
}
