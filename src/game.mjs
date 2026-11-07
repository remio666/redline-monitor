import fs from "node:fs";
import path from "node:path";
export function setGameBinding(
  c,
  {
    process: processName,
    mode = "",
    profileId = null,
    enabled = false,
    remove = false,
  },
) {
  return c.exclusive(async () => {
    if (typeof processName !== "string") throw Error("进程名称无效");
    const name = processName.trim().replace(/\.exe$/i, "");
    if (
      !name ||
      name.length > 120 ||
      /[\x00-\x1f/\\]/.test(name) ||
      typeof enabled !== "boolean" ||
      typeof remove !== "boolean"
    )
      throw Error("进程绑定参数无效");
    const local = c.backend.local;
    if (remove)
      local.games = local.games.filter(
        (g) => g.ProccessName.toLowerCase() !== name.toLowerCase(),
      );
    else {
      const profile = profileId
        ? c.config.profiles.find(
            (p) => p.id === profileId && p.monitor === c.selected,
          )
        : null;
      if (profileId && !profile) throw Error("场景与当前显示器不匹配");
      if (
        !profile &&
        !c
          .controls()
          .find((v) => v.key === "OP_DC_DisplayApplication")
          ?.options.some((o) => o.value === Number(mode))
      )
        throw Error("游戏模式无效");
      const entry = {
        ProccessName: name,
        AppName: name,
        bOpen: enabled,
        sApplicationUseMode: profile ? "" : String(mode),
        profileId: profile?.id || null,
      };
      const index = local.games.findIndex(
        (g) => g.ProccessName.toLowerCase() === name.toLowerCase(),
      );
      if (index < 0) local.games.push(entry);
      else local.games[index] = entry;
    }
    c.failedGameMarker = null;
    c.save();
    await c.backend.localData();
    c.log(remove ? "移除游戏绑定" : "保存游戏绑定", { process: name });
  });
}
export async function finishGameState(c) {
  if (!c.gameState || c.gameState.monitor !== c.selected) return;
  await c.restoreHDRSnapshot(c.gameState.snapshot, {
    file: "game-recovery.json",
    label: "游戏场景",
  });
  c.gameState = null;
}
export async function updateGameAutomation(c) {
  const local = c.backend.local,
    foreground = await c.native.request({ action: "foreground" });
  const game = local.gameSync
    ? local.games.find(
        (g) =>
          g.bOpen &&
          g.ProccessName.toLowerCase() === foreground.name.toLowerCase() &&
          (g.profileId || g.sApplicationUseMode !== ""),
      )
    : null;
  const marker = game
    ? c.selected +
      "/" +
      game.ProccessName +
      "/" +
      (game.profileId || game.sApplicationUseMode)
    : null;
  if (
    marker === c.gameState?.marker ||
    (marker && marker === c.failedGameMarker)
  )
    return;
  if (!game) {
    if (c.gameState) await c.exclusive(() => finishGameState(c));
    c.failedGameMarker = null;
    return;
  }
  await c.exclusive(async () => {
    if (c.gameState) await finishGameState(c);
    await c.backend.refresh();
    await c.readNative();
    const snapshot = {
      monitor: c.selected,
      windows: structuredClone(
        c.backend.data.GetDisPlay.Tag.DisPlay.MonitorHDR.Value,
      ),
      hardware: c.hardwareSnapshot(),
    };
    fs.writeFileSync(
      path.join(c.dataPath, "game-recovery.json"),
      JSON.stringify(snapshot, null, 2),
    );
    c.gameState = { marker, monitor: c.selected, snapshot };
    try {
      const profile = game.profileId
        ? c.config.profiles.find(
            (p) => p.id === game.profileId && p.monitor === c.selected,
          )
        : null;
      if (game.profileId && !profile) throw Error("绑定的游戏场景不存在");
      const result = await c.applyValues(
        profile
          ? profile.values
          : { OP_DC_DisplayApplication: Number(game.sApplicationUseMode) },
        profile?.name || "游戏模式",
      );
      if (!result.confirmed) throw Error("游戏场景应用失败，参数已回退");
    } catch (e) {
      c.failedGameMarker = marker;
      await finishGameState(c);
      throw e;
    }
  });
}
