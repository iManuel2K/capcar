/* global token, vehicle, workspace, capcarResearch, capcarPartNumber, textNode */
(() => {
  function render(output, findings, selectedVehicle, credential) {
    if (!findings.length) return;
    const section = document.createElement("section");
    section.className = "lens-finding";
    section.setAttribute("data-garage-feature", "");
    textNode(section, "Build from inspiration", "h3");
    textNode(
      section,
      "Choose visible ideas for a private build draft. No fitment, price or installation is assumed. No photos are stored.",
    );
    if (
      !selectedVehicle ||
      !workspace?.garage?.vehicles?.some((v) => v.id === selectedVehicle)
    ) {
      textNode(
        section,
        "Select your connected garage vehicle and scan again to turn these findings into a build.",
      );
      output.append(section);
      return;
    }
    const input = (label, type, value) => {
      const wrapper = document.createElement("label");
      wrapper.textContent = label;
      const field = document.createElement("input");
      field.type = type;
      field.value = value;
      wrapper.append(field);
      section.append(wrapper);
      return field;
    };
    const name = input("Build name", "text", "My inspiration build");
    name.maxLength = 60;
    const budget = input("Planned budget (€; 0 if not set)", "number", "0");
    budget.min = "0";
    budget.max = "1000000";
    budget.step = "1";
    const parts = [];
    for (const item of findings.slice(0, 5)) {
      const card = document.createElement("div");
      card.className = "result-card";
      const label = document.createElement("label");
      label.className = "choice";
      const check = document.createElement("input");
      check.type = "checkbox";
      label.append(
        check,
        " " + item.name + " · " + item.confidence + " category",
      );
      card.append(label);
      textNode(card, item.evidence);
      const stageLabel = document.createElement("label");
      stageLabel.textContent = "Build stage";
      const stage = document.createElement("select");
      for (const value of [
        "appearance",
        "foundation",
        "handling",
        "performance",
      ]) {
        const opt = document.createElement("option");
        opt.value = value;
        opt.textContent = value;
        stage.append(opt);
      }
      stageLabel.append(stage);
      card.append(stageLabel);
      section.append(card);
      parts.push({ item, check, stage });
    }
    const save = document.createElement("button");
    save.type = "button";
    save.textContent = "Save selected build ideas";
    save.disabled = true;
    const status = document.createElement("p");
    status.setAttribute("role", "status");
    const link = document.createElement("a");
    link.href = "https://capcar.dev/marketplace?view=research";
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = "Review draft & create build in CapCar ↗";
    link.hidden = true;
    parts.forEach(({ check }) =>
      check.addEventListener("change", () => {
        save.disabled = !parts.some((p) => p.check.checked);
      }),
    );
    let id;
    save.addEventListener("click", async () => {
      if (token !== credential || vehicle() !== selectedVehicle) {
        status.textContent = "Garage or account changed. Scan again.";
        return;
      }
      const cost = Number(budget.value);
      if (
        name.value.trim().length < 3 ||
        !Number.isInteger(cost) ||
        cost < 0 ||
        cost > 1000000
      ) {
        status.textContent = "Enter a build name and valid planned budget.";
        return;
      }
      save.disabled = true;
      try {
        // Retain the same id for retries; never create duplicate drafts from a timed-out save.
        id ||= crypto.randomUUID();
        await capcarResearch(
          "POST",
          {
            action: "save",
            entries: [
              {
                id,
                kind: "inspiration",
                payload: {
                  title: name.value.trim(),
                  vehicleId: selectedVehicle,
                  budget: cost,
                  parts: parts
                    .filter((p) => p.check.checked)
                    .map(({ item, stage }) => ({
                      title: item.name,
                      evidence: item.evidence,
                      confidence: item.confidence,
                      checks: item.checks,
                      stage: stage.value,
                      ...(capcarPartNumber(item.printedPartNumber)
                        ? {
                            partNumber: capcarPartNumber(
                              item.printedPartNumber,
                            ),
                          }
                        : {}),
                    })),
                },
              },
            ],
          },
          credential,
        );
        status.textContent =
          "Saved in your private research library. Confirm before creating the garage build.";
        link.hidden = false;
        parts.forEach(({ check, stage }) => {
          check.disabled = true;
          stage.disabled = true;
        });
        name.disabled = true;
        budget.disabled = true;
      } catch (e) {
        status.textContent = e.message;
        save.disabled = false;
      }
    });
    section.append(save, status, link);
    output.append(section);
  }
  window.capcarInspiration = { render };
})();
