import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

const REQUIRED_RAW_INPUT_FILES = [
  'orders.csv',
  'customers.csv',
  'experiment_assignment.csv',
  'stores.csv',
  'cost_rider_by_hour.csv',
  'cost_sheet.json',
];

function computeRawRebuildStatus() {
  const envDir = process.env.ZIPPTO_RAW_DATA_DIR?.trim();
  const rawDir = path.resolve(__dirname, envDir || 'data/raw');
  const dirExists = fs.existsSync(rawDir) && fs.statSync(rawDir).isDirectory();
  const missingFiles = dirExists
    ? REQUIRED_RAW_INPUT_FILES.filter((file) => {
        const full = path.join(rawDir, file);
        return !fs.existsSync(full) || !fs.statSync(full).isFile();
      })
    : [...REQUIRED_RAW_INPUT_FILES];

  return {
    available: missingFiles.length === 0,
    missingFiles,
    usingDefaultDir: !envDir,
  };
}

export default defineConfig(() => {
  return {
    define: {
      __RAW_REBUILD_STATUS__: JSON.stringify(computeRawRebuildStatus()),
    },
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
