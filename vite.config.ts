import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({ 
  base: "/royal-8-pool/",
  plugins: [react()],
});