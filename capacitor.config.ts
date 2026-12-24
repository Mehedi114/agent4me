import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.agent4me.app',
  appName: 'Agent4Me',
  webDir: 'public',
  // The app loads the hosted dashboard; Capacitor's injected bridge gives the
  // page on-device tools (Filesystem) so the agent can work with local files.
  server: {
    url: 'https://agent4me.vercel.app',
    cleartext: false,
  },
};

export default config;
