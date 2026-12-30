# Royal 8 Pool

A browser-first 3D 8-ball pool game. The client is built with React, Three.js and TypeScript. Firebase handles player identity and profile data; Colyseus will coordinate authoritative multiplayer matches.

## Stack
- React + Vite + TypeScript
- Three.js for the 3D table and balls
- Firebase Authentication + Cloud Firestore
- Colyseus client for real-time rooms (server implementation will live in a separate Node.js service)

## Run locally
1. Install Node.js 20 or newer.
2. Copy `.env.example` to `.env.local` and fill in the Firebase web app values.
3. Run `npm install`.
4. Run `npm run dev`.

## Current milestone
Project foundation: responsive game shell, initial 3D table scene, Firebase client initialization, and a Colyseus connection helper. Gameplay rules, deterministic physics, matchmaking, and private rooms are upcoming milestones.

Never commit service-account JSON files or private server secrets.