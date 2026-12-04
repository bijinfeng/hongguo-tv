/// <reference types="astro/client" />

interface ImportMetaEnv {
  /** Absolute origin of the separately deployed status API; defaults to the local service. */
  readonly PUBLIC_STATUS_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
