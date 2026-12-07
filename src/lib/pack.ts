/**
 * Which modpack this build of the planner serves and its canonical origin.
 * Everything pack-specific funnels through this module: dataset paths,
 * storage namespaces, branding, and site URL.
 */
export const PACK_ID = "susy";

export const PACK_LABEL = "SUSY Planner";

export const DEFAULT_SITE_URL = "https://susy-factory-flow-351335628256.europe-west1.run.app";

export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? DEFAULT_SITE_URL).replace(/\/+$/, "");

/** URL path segment under /public where datasets are served from. */
export const DATASET_PUBLIC_ROOT = "/datasets/susy";

export const DEFAULT_DATASET_MANIFEST_URL =
  process.env.NEXT_PUBLIC_SUSY_DATASET_MANIFEST_URL ??
  `${DATASET_PUBLIC_ROOT}/datasets.manifest.json`;

/** Local browser namespace for IndexedDB and localStorage keys. */
export const STORAGE_NAMESPACE = "susy-factory-flow";
