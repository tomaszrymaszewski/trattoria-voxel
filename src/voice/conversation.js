// Owned by task T2 (voice). CONTRACT — keep this exact API:
//
// export function createConversation({ uiRoot }) -> {
//   open(): void            // enter conversation mode (called when player presses E near Marco)
//   close(): void           // leave conversation mode (Esc also closes it internally)
//   isOpen(): boolean       // main loop freezes player movement while true
//   isSpeaking(): boolean   // true while Marco's reply audio is playing (for a talking animation)
//   setAnchor(x, y, visible): void // called every frame with Marco's head position in CSS pixels; subtitles render there
// }
export function createConversation({ uiRoot }) {
  let open = false;
  return {
    open() { open = true; },
    close() { open = false; },
    isOpen: () => open,
    isSpeaking: () => false,
    setAnchor() {},
  };
}
