import biscoito from "../assets/studio/agent_biscoito.jpg";
import lumi from "../assets/studio/agent_lumi.jpg";
import mochi from "../assets/studio/agent_mochi.jpg";
import pipoca from "../assets/studio/agent_pipoca.jpg";

export const mascots = [
  { name: "Mochi", src: mochi, seed: "zoya:mochi" },
  { name: "Pipoca", src: pipoca, seed: "zoya:pipoca" },
  { name: "Biscoito", src: biscoito, seed: "zoya:biscoito" },
  { name: "Lumi", src: lumi, seed: "zoya:lumi" },
];
export function mascot(seed: string, id?: string) {
  const picked = mascots.find((m) => m.seed === seed);
  if (picked || seed !== id) return picked;
  const index = id === "chief" ? 0 : Array.from(id).reduce((n, c) => (n * 31 + c.charCodeAt(0)) % mascots.length, 0);
  return mascots[index];
}
