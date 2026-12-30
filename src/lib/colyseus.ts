import { Client } from "@colyseus/sdk";

const endpoint = import.meta.env.VITE_COLYSEUS_URL || "ws://localhost:2567";

export const colyseusClient = new Client(endpoint);
export const colyseusEndpoint = endpoint;