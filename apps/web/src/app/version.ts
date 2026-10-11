import metadata from '../../../../package.json';

/** package.json is the release source of truth; alpha is a separate product status. */
export const APP_VERSION = metadata.version;
export const RELEASE_CHANNEL = metadata.releaseChannel;
