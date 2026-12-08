# S3 integration notes · 2026-12-07

Official sources:
- https://github.com/shengshu-ai/Vidu-S3
- https://huggingface.co/GensPI/Vidu-S3
- https://github.com/shengshu-ai/Vidu-S3/blob/df02c13508819fb9b27e9189d69c2d3f3018e5c9/director/service/api_contract.py
- https://github.com/shengshu-ai/Vidu-S3/blob/df02c13508819fb9b27e9189d69c2d3f3018e5c9/director/service/browser_protocol.py

Reviewed at upstream revision `df02c13508819fb9b27e9189d69c2d3f3018e5c9`. File digests and exact URLs are recorded in [provenance](UPSTREAM_PROVENANCE.json). These protocol checks do not validate an operational S3 deployment.

## Two distinct integration paths

The current application uses `POST https://api.vidu.cn/live/s_avatar/realtime` with `model: vidu-s2`, provider RTC tokens, an authenticated control WebSocket proxy and AliRTC. Replacing the model string with S3 is not a verified migration.

The released S3 stack separates Studio, Director and Engine. Director offers a browser protocol and first-handshake `SessionControl`. Engine provides model inference and H.264 media. The integration sketch here maps app state to Director messages; it does not implement the full handshake, model allocation, media transport, WebCodecs decoding or service lifecycle.

| App requirement | Reviewed S3 source field/event | Integration status |
| --- | --- | --- |
| Initial character/story rules | `SessionControl.persona.omni_instructions` | Builder + test |
| Default attentive actions | `prompts.omni_default_actions`, `motion.character_motion` | Builder + test |
| Typed chat | `text_input`, `mode: conversation`, `text` | Builder + test |
| NPC streaming transcript | `text_delta`, `transcript_done`, `response_id` | Mapper + test |
| Speech transcript | `user_transcript` | Mapper |
| Timing | `ttft_text`, `ttft_audio`, `stt_latency` | Mapper + test |
| Video service readiness | Server event `media_ready` with `url` | Mapped event; no video client |
| Goal/persona updates during live dialogue | `set_persona` selects a reviewed profile; arbitrary dynamic instructions require confirmation | Open integration question |
| Actual S3 rendering and media playback | Operational Director + Engine + media client | Not run in this package |

The S2 app's **client-to-proxy** `media_ready` message is an internal timing handshake. It is not the same as the S3 Director's **server-to-browser** `media_ready` event. Do not forward one blindly as the other.

## Current documentation feedback

On 2026-12-07, the GitHub README linked `s3-avatar/realtime/quick-start`, whereas the HF card still linked `s2-avatar/realtime/quick-start`. Fetching the S3 quick-start and component links returned HTTP 200 with navigation/footer and no article body. Client-side rendering or documentation rollout may explain this; ask maintainers for the canonical hosted S3 schema instead of asserting the endpoint is broken.

## Questions worth asking upstream

1. What is the supported hosted S3 Avatar session-creation schema, and which S2 RTC/signaling fields remain compatible?
2. How should a game change goal-specific persona instructions mid-session while retaining conversation history and appearance state?
3. Which media readiness/first-frame events should application timers and end-to-end latency measurements use?

Keep dialogue goals, achievements, account identity and quotas in the app server. Keep inference credentials server-side. A Static Space can showcase the game flow; running the released model is a separate deployment decision.
