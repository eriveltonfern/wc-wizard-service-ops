import { describe, expect, it } from "vitest";
import { shiftWindowLabel } from "@/components/field/kit";

describe("shiftWindowLabel", () => {
  it("mostra o nome do turno quando início e fim são iguais", () => {
    expect(shiftWindowLabel("manha", "manha")).toBe("Manhã");
    expect(shiftWindowLabel("tarde", "tarde")).toBe("Tarde");
    expect(shiftWindowLabel("noite", "noite")).toBe("Noite");
  });

  it("mostra Dia todo da manhã até a noite", () => {
    expect(shiftWindowLabel("manha", "noite")).toBe("Dia todo");
  });

  it("mostra Manhã a tarde quando a tarefa vale pelos dois turnos", () => {
    expect(shiftWindowLabel("manha", "tarde")).toBe("Manhã a tarde");
  });

  it("mostra Tarde a noite quando a tarefa vale pelos dois turnos", () => {
    expect(shiftWindowLabel("tarde", "noite")).toBe("Tarde a noite");
  });
});
