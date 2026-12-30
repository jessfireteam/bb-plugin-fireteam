// One-time carry-over of browser preferences saved under the plugin's earlier name.
try {
  for (const name of ["hide-titles", "groups", "fold", "beside"]) {
    const old = localStorage.getItem("daybook-" + name);
    if (old !== null && localStorage.getItem("fireteam-" + name) === null)
      localStorage.setItem("fireteam-" + name, old);
  }
} catch {}
