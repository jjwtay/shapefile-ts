/** Which packages the site documents, and where their source is linked. */
import type { ApiPackageEntry } from "./model.ts";

/** The packages the site documents, in sidebar order: every package that is published. None is yet. */
export const API_PACKAGES: readonly ApiPackageEntry[] = [];

/** The repository the site links to. */
export const REPOSITORY = "https://github.com/jjwtay/shapefile-ts";
