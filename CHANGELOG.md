# Changelog

## [1.0.0] - 2026-12-20

- Composer pill (slot `conversation.input.left`, order 30) that switches DSH Agent Team mode on/off for the current session without opening the model menu.
- Confirmation dialog before disabling when the session already has a recorded model selection (`modelSelection.lastUsed !== null`); toast on switch failure; Esc/Tab handling and focus return to the pill.
- Hidden for subagent sessions (only shown in red sessions); pending state guards double clicks.
- 4 Node smoke tests (`npm test`), no browser dependency.
