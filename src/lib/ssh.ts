/** Says what is wrong with an SSH public key, or null when it looks right. */
export function sshKeyProblem(key: string): string | null {
  const text = key.trim();
  if (/PRIVATE KEY/.test(text)) return "That is a private key. Never share it. Paste the public key, from the file that ends in .pub.";
  const [type = "", data = ""] = text.split(/\s+/);
  if (/[\r\n]/.test(text)) return "Paste one key, on a single line.";
  if (!/^(ssh-ed25519|ssh-rsa|ecdsa-sha2-nistp(256|384|521)|sk-ssh-ed25519@openssh\.com)$/.test(type) || !/^AAAA[A-Za-z0-9+/]{60,}={0,2}$/.test(data) || text.length > 4_000) {
    return "Paste your whole public key. It starts with ssh-ed25519 or ssh-rsa.";
  }
  return null;
}
