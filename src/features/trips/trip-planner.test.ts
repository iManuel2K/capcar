import { afterEach, describe, expect, it, vi } from "vitest";

import {
  createMapLinks,
  getTripPlannerStatus,
  planScenicTrip,
  planScenicTripWithFallback,
  tripPlannerRequestSchema,
} from "@/features/trips/trip-planner";

const request = tripPlannerRequestSchema.parse({
  vehicle: "2011 BMW E90 318i",
  region: "Black Forest",
  startDate: "2026-10-16",
  duration: 3,
  pace: "scenic",
  interests: ["roads", "photography"],
  useConnectedContext: true,
});

describe("trip planner", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("supports one-day requests and includes explicit departure/return in routing", async () => {
    const oneDay = tripPlannerRequestSchema.parse({
      ...request,
      duration: 1,
      origin: "Rüsselsheim",
      returnToStart: true,
      hoursPerDay: 3,
    });
    const plan = await planScenicTrip(oneDay, undefined, {});
    expect(plan.days).toHaveLength(1);
    expect(plan.stops.every((stop) => stop.day === 1)).toBe(true);
    expect(plan.stops[0].mapQuery).toBe("Rüsselsheim");
    expect(plan.stops.at(-1)?.mapQuery).toBe("Rüsselsheim");
    expect(plan.contextNotes.join(" ")).not.toContain("Calendar sync found");
    expect(plan.contextNotes.join(" ")).toContain("discovery unavailable");
  });
  it("builds a bounded multi-day draft", async () => {
    const plan = await planScenicTrip(request, {
      busyDates: ["2026-10-17"],
      mailSignals: [{ subject: "Hotel booking" }],
    });

    expect(plan.days).toHaveLength(3);
    expect(plan.days[2].date).toBe("2026-10-18");
    expect(plan.contextNotes.join(" ")).toContain("2026-10-17");
    expect(plan.verificationNote).toContain("Verify");
  });

  it("keeps the zero-cost deterministic fallback as the default", () => {
    expect(getTripPlannerStatus({})).toMatchObject({
      mode: "deterministic",
      configured: true,
    });
  });

  it("recognizes a configured native OpenAI planner", () => {
    expect(
      getTripPlannerStatus({
        CAPCAR_TRIP_PLANNER_MODE: "openai",
        OPENAI_API_KEY: "server-secret",
      }),
    ).toMatchObject({
      mode: "openai",
      configured: true,
      model: "gpt-5.4-mini",
    });
  });

  it("recognizes a configured Gemini planner", () => {
    expect(
      getTripPlannerStatus({
        CAPCAR_TRIP_PLANNER_MODE: "gemini",
        GEMINI_API_KEY: "user-secret",
      }),
    ).toMatchObject({
      mode: "gemini",
      configured: true,
      model: "gemini-3.5-flash-lite",
    });
  });

  it("uses a connected Gemini key for a structured trip plan", async () => {
    const fallback = await planScenicTrip(request);
    const generated = JSON.parse(JSON.stringify(fallback)) as Record<
      string,
      unknown
    >;
    for (const key of ["provider", "source", "researchSources", "mapLinks"])
      delete generated[key];
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        expect(input).toBe(
          "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",
        );
        expect(new Headers(init?.headers).get("x-goog-api-key")).toBe(
          "user-gemini-secret",
        );
        const requestBody = JSON.parse(String(init?.body)) as {
          generationConfig: {
            responseMimeType: string;
            responseJsonSchema: unknown;
          };
        };
        expect(requestBody.generationConfig.responseMimeType).toBe(
          "application/json",
        );
        expect(requestBody.generationConfig.responseJsonSchema).toBeTruthy();
        return Response.json({
          candidates: [
            {
              content: { parts: [{ text: JSON.stringify(generated) }] },
            },
          ],
        });
      },
    );
    vi.stubGlobal("fetch", fetchMock);

    const plan = await planScenicTrip(request, undefined, {
      CAPCAR_TRIP_PLANNER_MODE: "gemini",
      CAPCAR_TRIP_PLANNER_PROVIDER_NAME: "Your Gemini",
      CAPCAR_GEMINI_TRIP_PLANNER_MODEL: "gemini-3.5-flash-lite",
      GEMINI_API_KEY: "user-gemini-secret",
    });

    expect(plan.source).toBe("gemini");
    expect(plan.provider).toBe("Your Gemini");
    expect(plan.researchSources).toEqual([]);
  });

  it("uses nearby Roadbook evidence when Geoapify places is unavailable and cites selected stops only", async () => {
    const oneDay = tripPlannerRequestSchema.parse({
      ...request,
      region: "Rheingau",
      inputMode: "prompt",
      prompt: "A photo drive toward the Rhine",
      duration: 1,
      hoursPerDay: 4,
      origin: "Rüsselsheim",
    });
    const { provider, source, researchSources, mapLinks, ...generated } =
      await planScenicTrip({ ...oneDay, inputMode: "places" }, undefined, {});
    expect([provider, source, researchSources, mapLinks]).toHaveLength(4);
    const stop = {
      ...generated.stops[1],
      name: "Neroberg",
      area: "Wiesbaden",
      mapQuery: "Neroberg, Wiesbaden, Germany",
    };
    generated.stops[1] = stop;
    const venue = {
      id: "74a75d09-0947-44b3-b01c-019dc60f9946",
      name: stop.name,
      slug: "day-stop-neroberg",
      city: "Wiesbaden",
      country_code: "DE",
      category: "scenic_route",
      description: "Hillside viewpoint",
      access_status: "public_context",
      latitude: 50.099,
      longitude: 8.231,
      route_geojson: null,
      surface: null,
      length_m: null,
      noise_limit_db: null,
      opening_hours: {},
      booking_url: null,
      entry_price_cents: null,
      price_currency: "EUR",
      requirements: { trip_stop: { interests: ["photography"] } },
      source_label: "Official visitor information",
      source_url: "https://wiesbaden.example/neroberg",
      verification_status: "official_source",
      verified_at: null,
      distance_m: 18000,
    };
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input));
        if (url.pathname === "/v1/geocode/search")
          return Response.json({
            features: [{ geometry: { coordinates: [8.4, 50] } }],
          });
        if (url.pathname === "/v2/places")
          return new Response(null, { status: 503 });
        if (url.pathname === "/rest/v1/rpc/roadbook_venues_nearby") {
          expect(new Headers(init?.headers).get("apikey")).toBe(
            "catalog-anon-key",
          );
          return Response.json([
            venue,
            {
              ...venue,
              name: "Unselected stop",
              source_url: "https://wiesbaden.example/other",
            },
            { ...venue, name: "Private stop", access_status: "private" },
            { ...venue, name: "Too far", distance_m: 41000 },
          ]);
        }
        const payload = JSON.parse(String(init?.body));
        const providerInput = JSON.parse(payload.contents[0].parts[0].text);
        expect(
          providerInput.connectedContext.placeDiscovery.candidates.map(
            (candidate: { name: string }) => candidate.name,
          ),
        ).toEqual(["Neroberg", "Unselected stop"]);
        return Response.json({
          candidates: [
            { content: { parts: [{ text: JSON.stringify(generated) }] } },
          ],
        });
      },
    );
    vi.stubGlobal("fetch", fetchMock);
    const plan = await planScenicTrip(oneDay, undefined, {
      CAPCAR_TRIP_PLANNER_MODE: "gemini",
      GEMINI_API_KEY: "test-gemini-key",
      GEOAPIFY_API_KEY: "test-geoapify-key",
      NEXT_PUBLIC_SUPABASE_URL: "https://capcar-catalog.example",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "catalog-anon-key",
    });
    expect(plan.researchSources).toEqual([
      { label: "Roadbook · Neroberg", url: venue.source_url },
    ]);
    expect(plan.contextNotes.join(" ")).toContain(
      "2 nearby Roadbook suggestions",
    );
  });

  it("repairs a truncated Gemini itinerary in scenic prompt mode", async () => {
    const fixture = await planScenicTrip(request, undefined, {});
    const { provider, source, researchSources, mapLinks, ...generated } =
      fixture;
    expect([provider, source, researchSources, mapLinks]).toHaveLength(4);
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({
          candidates: [
            {
              finishReason: "MAX_TOKENS",
              content: { parts: [{ text: '{"title":' }] },
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          candidates: [
            {
              finishReason: "STOP",
              content: {
                parts: [
                  { thought: true, text: "Planning notes" },
                  { text: JSON.stringify(generated) },
                ],
              },
            },
          ],
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const result = await planScenicTrip(
      {
        ...request,
        inputMode: "prompt",
        origin: "Freiburg, Germany",
        hoursPerDay: 4,
        style: "scenic",
        returnToStart: true,
        prompt: "Plan a four-hour scenic loop through the Black Forest.",
      },
      undefined,
      {
        CAPCAR_TRIP_PLANNER_MODE: "gemini",
        GEMINI_API_KEY: "test-key",
      },
    );

    expect(result.source).toBe("gemini");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const retry = JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body));
    expect(retry.generationConfig.maxOutputTokens).toBe(8192);
    expect(retry.contents[0].parts[0].text).toContain("cut short");
  });

  it("uses a second Gemini model after a non-JSON gateway failure", async () => {
    const generated = { ...(await planScenicTrip(request, undefined, {})) };
    for (const key of ["provider", "source", "researchSources", "mapLinks"])
      Reflect.deleteProperty(generated, key);
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("Unavailable", { status: 503 }))
      .mockResolvedValueOnce(
        Response.json({
          candidates: [
            {
              finishReason: "STOP",
              content: { parts: [{ text: JSON.stringify(generated) }] },
            },
          ],
        }),
      );
    vi.stubGlobal("fetch", fetchMock);
    const plan = await planScenicTrip(request, undefined, {
      CAPCAR_TRIP_PLANNER_MODE: "gemini",
      GEMINI_API_KEY: "test-key",
    });
    expect(plan.source).toBe("gemini");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain(
      "/gemini-3.5-flash-lite:",
    );
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain(
      "/gemini-3.1-flash-lite:",
    );
    expect(
      new Headers(fetchMock.mock.calls[1]?.[1]?.headers).get("x-goog-api-key"),
    ).toBe("test-key");
    expect(plan.contextNotes.join(" ")).toContain("Flash-Lite 3.1");
    expect(fetchMock.mock.calls[0]?.[1]?.signal).toBe(
      fetchMock.mock.calls[1]?.[1]?.signal,
    );
  });

  it("shares one timeout and cancellation signal across Gemini location repair", async () => {
    const plan = await planScenicTrip(request, undefined, {});
    const generated = JSON.parse(JSON.stringify(plan)) as typeof plan;
    for (const key of ["provider", "source", "researchSources", "mapLinks"])
      Reflect.deleteProperty(generated, key);
    const timeout = vi.spyOn(AbortSignal, "timeout");
    const signals: Array<AbortSignal | null | undefined> = [];
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, init?: RequestInit) => {
        signals.push(init?.signal);
        return Response.json({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify(
                      signals.length === 1
                        ? {
                            ...generated,
                            stops: generated.stops.map((stop) => ({
                              ...stop,
                              mapQuery: "specified region",
                            })),
                          }
                        : generated,
                    ),
                  },
                ],
              },
            },
          ],
        });
      },
    );
    vi.stubGlobal("fetch", fetchMock);
    try {
      const result = await planScenicTrip(request, undefined, {
        CAPCAR_TRIP_PLANNER_MODE: "gemini",
        GEMINI_API_KEY: "test-key",
      });
      expect(result.source).toBe("gemini");
      expect(signals).toHaveLength(2);
      expect(signals[0]).toBe(signals[1]);
      expect(timeout).toHaveBeenCalledExactlyOnceWith(45000);
    } finally {
      timeout.mockRestore();
    }
  });

  it("requests a web-grounded structured plan from OpenAI", async () => {
    const fallback = await planScenicTrip(request);
    const generated = JSON.parse(JSON.stringify(fallback)) as Record<
      string,
      unknown
    >;
    for (const key of ["provider", "source", "researchSources", "mapLinks"])
      delete generated[key];
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        expect(input).toBe("https://api.openai.com/v1/responses");
        const requestBody = JSON.parse(String(init?.body)) as {
          tools: Array<{ type: string; search_context_size: string }>;
          input: Array<{ role: string; content: string }>;
          text: { format: { strict: boolean } };
        };
        expect(requestBody.tools).toEqual([
          { type: "web_search", search_context_size: "low" },
        ]);
        expect(requestBody.text.format.strict).toBe(true);
        const userInput = JSON.parse(requestBody.input[1].content) as {
          request: Record<string, unknown>;
          destinationInput: { type: string; prompt: string };
        };
        expect(userInput.request).not.toHaveProperty("region");
        expect(userInput.destinationInput).toMatchObject({
          type: "natural_language",
          prompt: "Drive from Rüsselsheim through Mainz",
        });
        return Response.json({
          output: [
            {
              type: "web_search_call",
              action: {
                sources: [
                  {
                    title: "Black Forest tourism",
                    url: "https://example.com/black-forest",
                  },
                ],
              },
            },
            {
              type: "message",
              content: [
                { type: "output_text", text: JSON.stringify(generated) },
              ],
            },
          ],
        });
      },
    );
    vi.stubGlobal("fetch", fetchMock);

    const plan = await planScenicTrip(
      {
        ...request,
        inputMode: "prompt",
        prompt: "Drive from Rüsselsheim through Mainz",
      },
      undefined,
      {
        CAPCAR_TRIP_PLANNER_MODE: "openai",
        OPENAI_API_KEY: "server-secret",
      },
    );

    expect(plan.source).toBe("openai");
    expect(plan.researchSources).toHaveLength(1);
    expect(plan.mapLinks.google).toContain("google.com/maps/dir");
  });

  it("uses a connected Claude key for a structured trip plan", async () => {
    const fallback = await planScenicTrip(request);
    const generated = JSON.parse(JSON.stringify(fallback)) as Record<
      string,
      unknown
    >;
    for (const key of ["provider", "source", "researchSources", "mapLinks"])
      delete generated[key];
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        expect(input).toBe("https://api.anthropic.com/v1/messages");
        expect(new Headers(init?.headers).get("x-api-key")).toBe(
          "user-claude-secret",
        );
        const requestBody = JSON.parse(String(init?.body)) as {
          tools: Array<{ name: string; input_schema: unknown }>;
        };
        expect(requestBody.tools[0].name).toBe("save_trip_plan");
        return Response.json({
          content: [
            {
              type: "tool_use",
              name: "save_trip_plan",
              input: generated,
            },
          ],
        });
      },
    );
    vi.stubGlobal("fetch", fetchMock);

    const plan = await planScenicTrip(request, undefined, {
      CAPCAR_TRIP_PLANNER_MODE: "anthropic",
      CAPCAR_TRIP_PLANNER_PROVIDER_NAME: "Your Claude",
      CAPCAR_ANTHROPIC_TRIP_PLANNER_MODEL: "claude-sonnet-4-5-20250929",
      ANTHROPIC_API_KEY: "user-claude-secret",
    });

    expect(plan.source).toBe("anthropic");
    expect(plan.provider).toBe("Your Claude");
    expect(plan.researchSources).toEqual([]);
  });

  it("returns a usable route draft when the live planner is unavailable", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

    const plan = await planScenicTripWithFallback(request, undefined, {
      CAPCAR_TRIP_PLANNER_MODE: "openai",
      OPENAI_API_KEY: "server-secret",
    });

    expect(plan.source).toBe("deterministic");
    expect(plan.days).toHaveLength(3);
    expect(plan.contextNotes.join(" ")).toContain("temporarily unavailable");
  });

  it("does not fabricate map destinations when prompt-based AI planning fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

    await expect(
      planScenicTripWithFallback(
        {
          ...request,
          inputMode: "prompt",
          prompt: "Drive from Rüsselsheim through Mainz",
        },
        undefined,
        {
          CAPCAR_TRIP_PLANNER_MODE: "openai",
          OPENAI_API_KEY: "server-secret",
        },
      ),
    ).rejects.toThrow("could not compose this route");
  });

  it("surfaces missing OpenAI credits without exposing provider details", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json(
          {
            error: {
              message:
                "You exceeded your current quota. Check billing. insufficient_quota",
            },
          },
          { status: 429 },
        ),
      ),
    );

    await expect(
      planScenicTripWithFallback(
        {
          ...request,
          inputMode: "prompt",
          prompt: "Drive from Rüsselsheim through Mainz",
        },
        undefined,
        {
          CAPCAR_TRIP_PLANNER_MODE: "openai",
          OPENAI_API_KEY: "server-secret",
        },
      ),
    ).rejects.toMatchObject({
      code: "openai_quota",
      status: 402,
    });
  });

  it("surfaces a Gemini free-tier limit clearly", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          Response.json(
            { error: { message: "RESOURCE_EXHAUSTED: quota exceeded" } },
            { status: 429 },
          ),
        ),
    );

    await expect(
      planScenicTripWithFallback(
        {
          ...request,
          inputMode: "prompt",
          prompt: "Drive from Rüsselsheim through Mainz",
        },
        undefined,
        {
          CAPCAR_TRIP_PLANNER_MODE: "gemini",
          GEMINI_API_KEY: "user-secret",
        },
      ),
    ).rejects.toMatchObject({
      code: "gemini_rate_limit",
      status: 429,
    });
  });

  it("creates encoded route handoffs for all supported maps", () => {
    const links = createMapLinks("Black Forest", [
      { mapQuery: "Baden-Baden, Germany" },
      { mapQuery: "Mummelsee parking" },
      { mapQuery: "Triberg, Germany" },
    ]);

    expect(links.google).toContain("Mummelsee+parking");
    expect(links.apple).toContain("Triberg%2C+Germany");
    expect(links.waze).toContain("Triberg%2C+Germany");
    expect(links.openStreetMap).toContain("Triberg%2C+Germany");
  });

  it("rejects oversized requests", () => {
    expect(() =>
      tripPlannerRequestSchema.parse({
        ...request,
        vehicle: "x".repeat(121),
      }),
    ).toThrow();
  });
});

describe("Gemini error classification", () => {
  afterEach(() => vi.unstubAllGlobals());
  it.each([
    [
      "Invalid value at generation_config.response_format.text.mime_type",
      "gemini_request",
      422,
    ],
    [
      "Invalid JSON payload received. Unknown name responseFormat",
      "gemini_request",
      422,
    ],
    ["API key not valid. Please pass a valid API key.", "gemini_auth", 503],
  ])(
    "classifies %s without blaming unrelated key credentials",
    async (message, code, status) => {
      vi.stubGlobal(
        "fetch",
        vi
          .fn()
          .mockResolvedValue(
            Response.json({ error: { message } }, { status: 400 }),
          ),
      );
      await expect(
        planScenicTrip(request, undefined, {
          CAPCAR_TRIP_PLANNER_MODE: "gemini",
          GEMINI_API_KEY: "test-key",
        }),
      ).rejects.toMatchObject({ code, status });
    },
  );
});
