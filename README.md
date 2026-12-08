# Heartlink · 心动回响

A character-driven relationship game: choose an identity, meet one of six characters, select one of twelve stories, and complete six interaction goals to earn a relationship title. The game layer is separate from the video model.

[S2 live application](https://heartlink-s3realtime-sully20261202.netlify.app/) · [Vidu S3 source](https://github.com/shengshu-ai/Vidu-S3) · [Vidu S3 models](https://huggingface.co/GensPI/Vidu-S3) · [中文说明](docs/README.zh-CN.md)

## What can I try?

| Path | What runs | Access |
| --- | --- | --- |
| Offline story | Deterministic story branches and goal matching in the browser | Local development; the included HF static Space needs no account or model |
| Existing live application | **Vidu S2 hosted API**, AliRTC, voice/video/text, optional mic/camera | Product login; realtime is allowlisted, registration alone does not grant it |
| S3 integration example | Reviewed Director control/message builders and transcript mapping | Protocol tests only; S3 inference and media playback are not integrated yet |

The current live application's URL contains `s3realtime`, but its backend request is `model: vidu-s2`. This is an application showcase and S3 integration discussion, not a claim of S3 deployment, fine-tuning or model benchmarks.

## Game features

- Identity: display name, gender, personality and adult character age.
- Six personalities, twelve scripts, three chapters and six goals per script.
- Story resume, relationship score, ending titles and downloadable memory cards.
- Live mode: synchronized character video/audio, text and speech transcripts, optional microphone and camera, independent device controls.
- A completed live story stays open for conversation; users explicitly end the call or view the title.
- SDK/session creation and RTC/control setup are prepared concurrently. Call timing starts after readiness confirmation.
- Account sessions, quotas and allowlists are server-owned. Story progress remains browser-local.

## Local development

Use Node.js 24+ and pnpm 11.25.0.

```bash
pnpm install --frozen-lockfile
pnpm build
pnpm test
pnpm dev
```

Open `http://127.0.0.1:4173/`. Local product mode has its own isolated account database. For live S2 mode, supply your own server-side `VIDU_API_KEY`, obtain the official AliRTC SDK at `assets/aliyun-rtc-sdk.js`, replace demonstration portraits with authorized avatar portraits, and add your own test identifier to the local allowlist. See [deployment](docs/DEPLOYMENT.md). No production account identifiers, secrets, model weights or user image attachments are included.

The abstract JPEG cards are clearly marked demonstration placeholders. They let reviewers run the UI; they are not portraits validated for model inference.

## S3 discussion and integration

Read [S3 integration notes](docs/S3_INTEGRATION.md) and [measured behavior](docs/EVALUATION.md). `integrations/s3-director.mjs` provides:

- initial `SessionControl` persona and behavior configuration;
- `text_input` messages in `conversation` mode;
- partial/final transcript normalization and latency event mapping.

It does **not** connect to Director, run Engine, decode H.264, acquire GPU capacity or replace the current S2 provider. The next integration step needs an operational S3 Director/Engine service and media client. The official repository documents its GPU requirements; the separate [HF community demo](https://huggingface.co/spaces/hugging-apps/vidu-s3-avatar) is linked for trying released S3 capabilities.

## Community

Use this application's issues for app bugs. Model issues belong in the [upstream repo](https://github.com/shengshu-ai/Vidu-S3/issues); the [HF demo discussion](https://huggingface.co/GensPI/Vidu-S3/discussions/1) is a relevant place to discuss app demos and model integration. Drafts are provided in the release materials.

Try the [published story Space](https://huggingface.co/spaces/sullyHF/heartlink) and [leave feedback](https://huggingface.co/spaces/sullyHF/heartlink/discussions/1). See [community guidance](docs/COMMUNITY.md).

See [contributing](CONTRIBUTING.md) and [source/asset license status](LICENSES.md). Code licensing is awaiting the owner's selection; Vidu and third-party licenses apply separately.

Published no-login demo: [HF Space](https://huggingface.co/spaces/sullyHF/heartlink) · [App community](https://huggingface.co/spaces/sullyHF/heartlink/discussions). Project source: [HF-Sully/heartlink](https://github.com/HF-Sully/heartlink).

![Community discussion helper](docs/heartlink-community-discussion.png)
