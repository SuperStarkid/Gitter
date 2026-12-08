export const portalScript = "coding-portal";

export const selectorFields = [
  ["titleSelector", "Problem title"],
  ["codeSelector", "Code editor"],
  ["languageSelector", "Language control"],
  ["submitSelector", "Submit button"],
  ["successSelector", "Judge result"]
];

export function portalPattern(origin) {
  const url = new URL(origin);
  if (url.protocol !== "https:" || url.port || url.origin !== origin) {
    throw new Error("Use an HTTPS portal address on the default port.");
  }
  return `${url.origin}/*`;
}
