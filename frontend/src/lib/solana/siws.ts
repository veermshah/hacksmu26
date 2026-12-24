/**
 * Sign In With Solana message format, shared by the browser (to build the message the
 * wallet signs) and the server (to parse and check it). Modeled on the SIWS / EIP-4361
 * text format so wallets display it sensibly.
 */

export const SIWS_STATEMENT =
  "Sign in to HackOdds. This only proves you own this wallet. Credits are free play money with no cash value.";

export interface SiwsFields {
  domain: string;
  address: string;
  statement: string;
  uri: string;
  version: "1";
  chainId: string;
  nonce: string;
  issuedAt: string;
}

export function buildSiwsMessage(input: Omit<SiwsFields, "statement" | "version"> & { statement?: string }): string {
  const statement = input.statement ?? SIWS_STATEMENT;
  return [
    `${input.domain} wants you to sign in with your Solana account:`,
    input.address,
    "",
    statement,
    "",
    `URI: ${input.uri}`,
    "Version: 1",
    `Chain ID: ${input.chainId}`,
    `Nonce: ${input.nonce}`,
    `Issued At: ${input.issuedAt}`,
  ].join("\n");
}

const HEADER_SUFFIX = " wants you to sign in with your Solana account:";

/** Strict parser: returns null unless the message has exactly the shape buildSiwsMessage produces. */
export function parseSiwsMessage(message: string): SiwsFields | null {
  if (message.length > 2048) return null;
  const lines = message.split("\n");
  if (lines.length !== 10) return null;
  const [header, address, blank1, statement, blank2, uri, version, chainId, nonce, issuedAt] = lines;
  if (!header.endsWith(HEADER_SUFFIX) || blank1 !== "" || blank2 !== "") return null;
  const domain = header.slice(0, -HEADER_SUFFIX.length);
  const field = (line: string, key: string) => (line.startsWith(`${key}: `) ? line.slice(key.length + 2) : null);
  const fields = {
    uri: field(uri, "URI"),
    version: field(version, "Version"),
    chainId: field(chainId, "Chain ID"),
    nonce: field(nonce, "Nonce"),
    issuedAt: field(issuedAt, "Issued At"),
  };
  if (!domain || !address || !statement) return null;
  if (Object.values(fields).some((v) => v === null || v === "")) return null;
  if (fields.version !== "1") return null;
  return {
    domain,
    address,
    statement,
    uri: fields.uri!,
    version: "1",
    chainId: fields.chainId!,
    nonce: fields.nonce!,
    issuedAt: fields.issuedAt!,
  };
}
