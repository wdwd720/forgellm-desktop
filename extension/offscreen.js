const BRIDGE_PORT = 31337;
const BRIDGE_URL = `http://127.0.0.1:${BRIDGE_PORT}`;
const RECONNECT_DELAY_MS = 3000;

let eventSource = null;
let reconnectTimer = null;

function errorMessage(err) {
  if (err instanceof Error && err.message) {
    return err.message;
  }
  if (typeof err?.message === "string" && err.message) {
    return err.message;
  }
  return String(err || "Unknown offscreen bridge error.");
}

function clearReconnectTimer() {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
}

async function reportResult(actionId, type, result, error = null) {
  if (!actionId || !type) {
    return;
  }
  try {
    await fetch(`${BRIDGE_URL}/result`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ actionId, type, result, error }),
    });
  } catch (err) {
    console.warn("Failed to report result to ForgeLLM bridge from offscreen host", err);
  }
}

function scheduleReconnect() {
  clearReconnectTimer();
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connectToBridge();
  }, RECONNECT_DELAY_MS);
}

function closeEventSource(source) {
  if (!source) {
    return;
  }
  try {
    source.close();
  } catch {
    // Ignore close errors from stale EventSource instances.
  }
}

function connectToBridge() {
  clearReconnectTimer();
  closeEventSource(eventSource);

  const source = new EventSource(`${BRIDGE_URL}/events`);
  eventSource = source;

  source.onopen = async () => {
    try {
      await fetch(`${BRIDGE_URL}/register`, { method: "POST" });
    } catch (err) {
      console.warn("Offscreen bridge failed to send register ping", err);
    }
  };

  source.onmessage = (event) => {
    let data;
    try {
      data = JSON.parse(event.data || "{}");
    } catch (err) {
      console.error("Offscreen bridge failed to parse SSE payload", err);
      return;
    }

    const actionId = data?.actionId;
    const type = data?.type;
    const payload = data?.payload;

    if (!actionId || !type) {
      console.warn("Offscreen bridge received invalid action payload", data);
      return;
    }

    chrome.runtime
      .sendMessage({
        source: "forge-offscreen",
        kind: "dispatch-action",
        actionId,
        type,
        payload,
      })
      .then(async (response) => {
        if (response?.ok !== true) {
          const reason = typeof response?.error === "string" && response.error
            ? response.error
            : "No acknowledgement from service worker.";
          await reportResult(actionId, type, null, `Service worker rejected action dispatch: ${reason}`);
        }
      })
      .catch(async (err) => {
        await reportResult(actionId, type, null, `Failed to dispatch action to service worker: ${errorMessage(err)}`);
      });
  };

  source.onerror = () => {
    if (eventSource === source) {
      closeEventSource(source);
      eventSource = null;
    }
    scheduleReconnect();
  };
}

window.addEventListener("beforeunload", () => {
  clearReconnectTimer();
  closeEventSource(eventSource);
  eventSource = null;
});

connectToBridge();
