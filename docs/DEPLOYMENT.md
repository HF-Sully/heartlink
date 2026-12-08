# Deployment

## GitHub

Create a new repository under your own account/organization, upload this package, and enable Issues. The included CI runs build and tests; it has read-only repository permissions and does not deploy or post comments. Choose an application code license before advertising the repository as open-source.

## Hugging Face

Create a **Static Space** under your own namespace and upload the contents of the separate `huggingface-space` package to its repository root. Its README metadata sets `sdk: static` and `app_file: index.html`. It runs the browser story demo, stores progress in that browser and links to external realtime experiences. No model weights, GPU, account collection or secrets are required. Enable the Space's Community discussions for feedback.

This is a Space, not a new model or a fine-tuned Vidu checkpoint. Do not use `base_model`/`models` metadata to imply actual S3 inference in this static demo.

## Independent S2 live deployment

Use a new Netlify project and database. Set your own `VIDU_API_KEY`, stable `BETTER_AUTH_SECRET`, and `HEARTLINK_PUBLIC_URL` (or Netlify's URL). Supply the AliRTC SDK and authorized portrait images. Add only the identifiers you choose to your server-side allowlist; this public package seeds none. The copied migrations describe a fresh public deployment, not migrations to replace the existing production application's account records.

Run `pnpm build` / `pnpm test`, link your new project with the official CLI, run `pnpm exec netlify build`, then use the included hidden-input deployment helper. Do not link this community export to the existing production project or copy its private secrets/database.

## S3

Follow the upstream repository's exact runtime, hardware and model access instructions. This package does not provision GPUs, accept upstream terms for you, download models or automatically deploy S3. Consult `S3_INTEGRATION.md` and validate the complete media path before changing the reported runtime.
