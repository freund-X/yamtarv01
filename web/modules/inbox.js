/* Confirm the Apps Script receipt before marking a note as delivered. */
(function (root) {
  "use strict";
  async function postToInbox(endpoint, payload) {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload),
      redirect: "follow",
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const receipt = await res.json();
    if (receipt?.ok !== true || !payload.id || receipt.id !== payload.id) {
      throw new Error("Missing matching inbox receipt");
    }
    return receipt.id;
  }
  if (typeof module !== "undefined") module.exports = postToInbox;
  else root.NADITANTRA_INBOX = { postToInbox };
})(globalThis);
