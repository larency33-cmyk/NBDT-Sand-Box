import {defineConfig,loadEnv} from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import {ssoApiPlugin} from './server/vite-sso-plugin.mjs';
export default defineConfig(({mode})=>({
  plugins:[react(),tailwindcss(),ssoApiPlugin({...loadEnv(mode,process.cwd(),''),...process.env})],
  server:{host:'127.0.0.1'},
}));
