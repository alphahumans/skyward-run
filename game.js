(() => {
  'use strict';

  // =========================================================================
  // SKYWARD ENGINE (Pure Browser JavaScript — zero backend / Python API)
  // Register biomes, enemies, bosses, and build worlds/levels declaratively!
  // =========================================================================
  const SkywardEngine = (() => {
    const biomes = {};
    const enemyRegistry = {};
    const worlds = [];

    function registerBiome(key, cfg) {
      biomes[key] = cfg;
      return cfg;
    }

    function registerBoss(id, spec) {
      enemyRegistry[id] = { id, isBoss: true, maxPhases: spec.maxPhases || 1, ...spec };
    }
    function registerEnemy(type, spec) {
      enemyRegistry[type] = spec;
      return spec;
    }

    class LevelBuilder {
      constructor(id, name, biomeKey, opts = {}) {
        this.data = {
          id,
          name,
          biomeKey,
          theme: biomes[biomeKey],
          isBossLevel: !!opts.isBossLevel,
          bossName: opts.bossName || '',
          worldW: 2200,
          worldH: 760,
          spawn: { x: 80, y: 455 },
          goal: { x: 1900, y: 360 },
          platforms: [], springs: [], spikes: [], saws: [], flames: [], droppers: [],
          checkpoints: [], hearts: [], coins: [], enemies: [], puzzles: [], props: []
        };
      }
      size(w, h = 760) { this.data.worldW = w; this.data.worldH = h; return this; }
      spawn(x, y) { this.data.spawn = { x, y }; return this; }
      goal(x, y) { this.data.goal = { x, y }; return this; }
      ground(x, y, w, h = 360) { this.data.platforms.push({ x, y, w, h, type: 'solid' }); return this; }
      bridge(x, y, w, h = 24) { this.data.platforms.push({ x, y, w, h, type: 'bridge' }); return this; }
      crumble(x, y, w = 98, h = 24) { this.data.platforms.push({ x, y, w, h, type: 'crumble' }); return this; }
      movingX(x, y, w, rangeX, speed = 0.95) { this.data.platforms.push({ x, y, w, h: 24, type: 'moving', vx: true, rangeX, speed }); return this; }
      movingY(x, y, w, rangeY, speed = 0.95) { this.data.platforms.push({ x, y, w, h: 24, type: 'moving', vy: true, rangeY, speed }); return this; }
      spring(x, y) { this.data.springs.push({ x, y }); return this; }
      spikes(x, y, w = 48) { this.data.spikes.push({ x, y, w }); return this; }
      saw(x, y, rangeX = 68, speed = 1.35, r = 18) { this.data.saws.push({ x, y, rangeX, speed, r }); return this; }
      flame(x, y, period = 3.2, offset = 0) { this.data.flames.push({ x, y, period, offset }); return this; }
      dropper(x, y, floorY) { this.data.droppers.push({ x, y, floorY }); return this; }
      checkpoint(x, y) { this.data.checkpoints.push({ x, y }); return this; }
      heart(x, y) { this.data.hearts.push({ x, y }); return this; }
      prop(kind, x, y, scale = 1, variant = 0) {
        this.data.props.push({ kind, x, y, scale, variant });
        return this;
      }
      puzzle(switchX, switchY, gateX, gateY, gateH = 122, color = '#38bdf8') {
        this.data.puzzles.push({ switchX, switchY, gateX, gateY, gateH, color });
        return this;
      }
      coin(x, y) { this.data.coins.push({ x, y }); return this; }
      coinRow(x, y, count = 3, dx = 36) { for (let i = 0; i < count; i++) this.data.coins.push({ x: x + i * dx, y }); return this; }
      coinArc(cx, cy, count = 4, rx = 70, ry = 28) {
        for (let i = 0; i < count; i++) {
          const a = Math.PI + (i / (count - 1)) * Math.PI;
          this.data.coins.push({ x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry });
        }
        return this;
      }
      enemy(type, x, y, opts = {}) {
        const spec = enemyRegistry[type] || { hp: 1 };
        this.data.enemies.push({ type, x, y, hp: opts.hp ?? spec.hp, ...opts });
        return this;
      }
      boss(type, x, y, minX, maxX, hp) {
        const spec = enemyRegistry[type];
        this.data.isBossLevel = true;
        this.data.bossName = spec.title || 'BOSS';
        this.data.enemies.push({ type, x, y, minX, maxX, hp: hp ?? spec.hp, isBoss: true });
        return this;
      }
      build() { return this.data; }
    }

    function seededRand(seed) {
      let s = seed % 2147483647;
      if (s <= 0) s += 2147483646;
      return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
    }

    const BIOME_PROPS = {
      meadow:  ['tree', 'bush', 'flower', 'grass', 'mushroom'],
      cavern:  ['crystal', 'stalagmite', 'lantern', 'shroom_glow'],
      glacier: ['pine', 'ice_spire', 'snowdrift', 'frost_bush'],
      mars:    ['mars_rock', 'alien_fern', 'antenna', 'mars_arch'],
      citadel: ['pillar', 'brazier', 'banner', 'obelisk'],
      volcano: ['char_tree', 'lava_rock', 'ember_vent', 'obsidian_spire']
    };

    function decoratePlatform(b, biomeKey, sx, sy, sw, rng, avoidZones = []) {
      const propList = BIOME_PROPS[biomeKey] || BIOME_PROPS.meadow;
      const count = Math.max(2, Math.floor(sw / 72));
      for (let i = 0; i < count; i++) {
        const px = sx + 22 + ((i + rng() * 0.72) / count) * (sw - 44);
        if (avoidZones.some(z => Math.abs(px - z) < 38)) continue;
        const kind = propList[Math.floor(rng() * propList.length)];
        const scale = 0.8 + rng() * 0.52;
        const variant = Math.floor(rng() * 3);
        b.prop(kind, px, sy, scale, variant);
      }
    }

    function buildWorldStages(worldCfg) {
      const stages = [];
      const wIdx = worlds.length;
      worlds.push(worldCfg);

      // Tougher enemy scaling per world
      const hpBonus = wIdx === 0 ? 0 : wIdx <= 2 ? 1 : wIdx <= 4 ? 2 : 3;
      const speedMult = 1 + wIdx * 0.08;
      const eliteChance = wIdx >= 2 ? Math.min(0.45, 0.14 + (wIdx - 2) * 0.09) : 0;

      function spawnScaledEnemy(b, type, x, y, opts = {}, rng) {
        const baseSpec = enemyRegistry[type] || { hp: 1, speed: 50, gold: 2 };
        const isElite = rng() < eliteChance && type !== 'turret';
        const extraHp = (type === 'golem' ? Math.max(0, hpBonus - 1) : hpBonus) + (isElite ? 2 : 0);
        const finalHp = (opts.hp ?? baseSpec.hp) + extraHp;
        const finalSpeed = (opts.speed ?? baseSpec.speed ?? 50) * speedMult * (isElite ? 1.18 : 1);
        b.enemy(type, x, y, {
          ...opts,
          hp: finalHp,
          speedMult: speedMult * (isElite ? 1.18 : 1),
          speed: finalSpeed,
          elite: isElite,
          goldBonus: isElite ? 3 : 0
        });
      }

      for (let sub = 0; sub < worldCfg.names.length; sub++) {
        const id = wIdx * 5 + sub;
        const isBossStage = (sub === worldCfg.names.length - 1);
        const b = new LevelBuilder(id, worldCfg.names[sub], worldCfg.biome, {
          isBossLevel: isBossStage,
          bossName: isBossStage ? (enemyRegistry[worldCfg.bossType]?.title || 'BOSS') : ''
        });
        const rng = seededRand(4090 + id * 173);

        b.spawn(80, 455);
        b.ground(0, 530, 400);
        decoratePlatform(b, worldCfg.biome, 0, 530, 400, rng, [80, 210]);
        b.coinRow(190, 506, 3, 38);

        let curX = 400;
        let curY = 530;
        // Bigger levels: 10–14 segments for normal stages, 4 for boss approaches
        const segments = isBossStage ? 4 : (10 + Math.min(4, Math.floor(wIdx * 0.7) + (sub >= 2 ? 1 : 0)));
        const puzzleSlots = isBossStage ? [] : (wIdx >= 2 ? [3, segments - 3] : [Math.floor(segments * 0.42)]);
        const midCheckpoint = Math.floor(segments * 0.5);
        const lateCheckpoint = segments >= 11 ? Math.floor(segments * 0.78) : -1;

        for (let s = 0; s < segments; s++) {
          const gap = 82 + Math.floor(rng() * 34);
          const dy = Math.round((rng() - 0.5) * 74);
          const nextY = Math.max(338, Math.min(542, curY + Math.max(-62, Math.min(62, dy))));
          const roll = rng();

          // Set-piece A: Crumble Gauntlet
          if (!isBossStage && s > 0 && roll < 0.16 && (wIdx >= 1 || sub >= 1)) {
            const count = wIdx >= 3 && rng() < 0.5 ? 3 : 2;
            let cx = curX + gap;
            let cy = Math.max(355, Math.min(515, curY - 10));
            const startCx = cx;
            for (let c = 0; c < count; c++) {
              b.crumble(cx, cy, 102);
              b.coin(cx + 51, cy - 24);
              if (c < count - 1) { cx += 172; cy = Math.max(342, Math.min(505, cy - 14)); }
            }
            if (wIdx >= 1) {
              spawnScaledEnemy(b, worldCfg.airEnemy, startCx + 95, cy - 108, { minX: startCx - 25, maxX: cx + 115, ampY: 32, speed: 1.55 }, rng);
            }
            curX = cx + 102; curY = cy;
          // Set-piece B: Moving Platform Elevator / Ferry
          } else if (!isBossStage && s > 0 && roll < 0.30) {
            const mx = curX + 86;
            const my = Math.max(352, Math.min(512, curY - 12));
            if (rng() < 0.52) {
              b.movingX(mx + 56, my, 124, 78, 0.92 + wIdx * 0.09);
              b.coinRow(mx + 68, my - 24, 3, 38);
              if (wIdx >= 3) spawnScaledEnemy(b, worldCfg.airEnemy, mx + 120, my - 115, { minX: mx - 10, maxX: mx + 250, ampY: 28, speed: 1.55 }, rng);
              curX = mx + 262; curY = my;
            } else {
              b.movingY(mx, my - 24, 120, 70, 0.92 + wIdx * 0.08);
              b.coin(mx + 60, my - 102);
              curX = mx + 122; curY = Math.max(340, my - 30);
            }
          // Set-piece C: Fortress / Stepped Plateau Climb
          } else if (!isBossStage && s > 0 && roll < 0.42 && s < segments - 2) {
            const stepW = 220 + Math.floor(rng() * 50);
            const sx1 = curX + gap;
            const sy1 = Math.max(390, Math.min(535, curY));
            const sy2 = sy1 - 58;
            const sx2 = sx1 + stepW + 64;
            b.ground(sx1, sy1, stepW);
            b.ground(sx2, sy2, stepW + 40);
            decoratePlatform(b, worldCfg.biome, sx1, sy1, stepW, rng, [sx1 + 40]);
            decoratePlatform(b, worldCfg.biome, sx2, sy2, stepW + 40, rng, [sx2 + 90]);
            b.coinRow(sx1 + 52, sy1 - 24, 3, 34);
            b.coinArc(sx2 + (stepW + 40) / 2, sy2 - 28, 4, 68, 26);
            spawnScaledEnemy(b, worldCfg.enemies[0], sx1 + 90, sy1, { minX: sx1 + 20, maxX: sx1 + stepW - 24 }, rng);
            const topType = worldCfg.enemies[Math.floor(rng() * worldCfg.enemies.length)];
            if (topType === 'drone' || topType === 'wisp') {
              spawnScaledEnemy(b, topType, sx2 + 70, sy2 - 110, { minX: sx2 + 12, maxX: sx2 + stepW + 10, ampY: 28, speed: 1.5 }, rng);
            } else if (topType === 'turret') {
              spawnScaledEnemy(b, topType, sx2 + stepW - 10, sy2, { dir: -1, fireRate: Math.max(1.55, 2.65 - wIdx * 0.2) }, rng);
            } else {
              spawnScaledEnemy(b, topType, sx2 + 65, sy2, { minX: sx2 + 20, maxX: sx2 + stepW + 10 }, rng);
            }
            if (wIdx >= 1) b.spikes(sx2 + 34, sy2, 48);
            curX = sx2 + stepW + 40; curY = sy2;
          // Set-piece D: Rich Solid Segment (High-Low canopy routes, puzzles, hazard alleys, multi-enemy)
          } else {
            const segW = 430 + Math.floor(rng() * 190);
            const sx = curX + gap;
            b.ground(sx, nextY, segW);

            const avoid = [];
            if (s === midCheckpoint || s === lateCheckpoint) {
              b.checkpoint(sx + 48, nextY);
              avoid.push(sx + 48);
            }

            // High/Low multi-tier bridges
            if (rng() < 0.78) {
              const bw = 132 + Math.floor(rng() * 48);
              const bx = sx + Math.floor((segW - bw) * 0.45);
              const by = nextY - 94;
              b.bridge(bx, by, bw);
              b.coinRow(bx + 24, by - 24, 3, 36);
              if (rng() < 0.34 || isBossStage) b.heart(bx + bw / 2, by - 64);
              // Second high canopy tier on big segments
              if (!isBossStage && segW >= 510 && rng() < 0.55) {
                const b2x = Math.min(sx + segW - 132, bx + bw + 34);
                const b2y = by - 82;
                b.bridge(b2x, b2y, 118);
                b.coinRow(b2x + 22, b2y - 24, 3, 36);
                if (rng() < 0.35) b.heart(b2x + 59, b2y - 62);
              }
            } else {
              b.coinArc(sx + segW / 2, nextY - 26, 4, 70, 28);
            }

            if (rng() < 0.36 && segW >= 420 && !isBossStage) {
              const spX = sx + segW - 76;
              b.spring(spX, nextY);
              b.coinRow(spX - 40, nextY - 190, 3, 38);
              avoid.push(spX);
            }

            // Puzzles (1–2 per stage depending on world)
            const isPuzzleSeg = !isBossStage && segW >= 440 && puzzleSlots.includes(s);
            if (isPuzzleSeg) {
              const pbx = sx + Math.floor(segW * 0.22);
              const pby = nextY - 98;
              b.bridge(pbx, pby, 120);
              const gx = sx + segW - 94;
              b.puzzle(pbx + 60, pby - 20, gx, nextY - 122, 122, worldCfg.biome === 'volcano' ? '#f97316' : worldCfg.biome === 'mars' ? '#4ade80' : '#38bdf8');
              b.coinRow(pbx + 18, pby - 26, 2, 36);
              b.spikes(sx + Math.floor(segW * 0.48), nextY, 48);
              avoid.push(gx, sx + Math.floor(segW * 0.48) + 24);
            } else if (!isBossStage && segW >= 420) {
              const obRoll = rng();
              const ox = sx + Math.floor(segW * 0.42);
              if (obRoll < 0.30) b.spikes(ox, nextY, 48 + (wIdx >= 2 ? 16 : 0));
              else if (obRoll < 0.56) b.saw(sx + Math.floor(segW * 0.5), nextY - 16, 78, 1.48 + wIdx * 0.16);
              else if (obRoll < 0.78 && wIdx >= 1) b.flame(ox + 18, nextY, Math.max(1.95, 2.95 - wIdx * 0.16), rng() * 2);
              else b.dropper(sx + Math.floor(segW * 0.48), nextY - 210, nextY);
              avoid.push(ox + 24);
              // Extra hazard in higher worlds
              if (wIdx >= 1 && segW >= 470 && rng() < 0.62) {
                const ox2 = sx + Math.floor(segW * 0.74);
                if (wIdx >= 3 && rng() < 0.42) b.flame(ox2, nextY, Math.max(1.85, 2.75 - wIdx * 0.14), rng() * 2);
                else b.spikes(ox2, nextY, 48);
                avoid.push(ox2 + 24);
              }
            }

            decoratePlatform(b, worldCfg.biome, sx, nextY, segW, rng, avoid);

            // Multi-enemy scaling: 1 enemy in W1, 2 on wide segments in W2–W6 (plus bonus flyer in W4–W6)
            const safeMin = sx + ((s === midCheckpoint || s === lateCheckpoint) ? 115 : 32);
            const safeMax = sx + segW - 50;
            if (safeMax - safeMin > 130) {
              const pool = worldCfg.enemies;
              const enemyCount = (!isBossStage && wIdx >= 1 && segW >= 480) ? 2 : 1;
              for (let ei = 0; ei < enemyCount; ei++) {
                const picked = pool[Math.floor(rng() * pool.length)];
                const ex = safeMin + 48 + (ei === 0 ? 0 : Math.floor((safeMax - safeMin) * 0.46));
                if (picked === 'drone' || picked === 'wisp') {
                  spawnScaledEnemy(b, picked, ex, nextY - 115 - ei * 24, { minX: sx + 15, maxX: sx + segW - 35, ampY: 32, speed: 1.5 }, rng);
                } else if (picked === 'turret') {
                  spawnScaledEnemy(b, picked, Math.min(safeMax - 12, ex + 80), nextY, { dir: -1, fireRate: Math.max(1.45, 2.65 - wIdx * 0.22) }, rng);
                } else {
                  spawnScaledEnemy(b, picked, Math.min(safeMax - 20, ex), nextY, { minX: safeMin, maxX: safeMax - 16 }, rng);
                }
              }
              if (!isBossStage && wIdx >= 3 && rng() < 0.45) {
                spawnScaledEnemy(b, worldCfg.airEnemy, safeMin + 90, nextY - 142, { minX: sx + 20, maxX: sx + segW - 40, ampY: 34, speed: 1.65 }, rng);
              }
            }
            curX = sx + segW; curY = nextY;
          }
        }

        if (isBossStage) {
          // Dedicated wide Boss Arena with side bridges, scenery & healing hearts!
          const arenaX = curX + 90;
          const arenaY = 480;
          const arenaW = 700;
          b.checkpoint(arenaX + 46, arenaY);
          b.ground(arenaX, arenaY, arenaW);
          decoratePlatform(b, worldCfg.biome, arenaX, arenaY, arenaW, rng, [arenaX + 46, arenaX + arenaW - 86]);
          b.bridge(arenaX + 100, arenaY - 96, 134);
          b.bridge(arenaX + 450, arenaY - 96, 134);
          b.heart(arenaX + 167, arenaY - 150);
          b.heart(arenaX + 517, arenaY - 150);
          b.coinRow(arenaX + 124, arenaY - 120, 3, 36);
          b.coinRow(arenaX + 474, arenaY - 120, 3, 36);
          b.boss(worldCfg.bossType, arenaX + 435, arenaY, arenaX + 90, arenaX + arenaW - 76, worldCfg.bossHp);
          b.goal(arenaX + arenaW - 86, arenaY - 72);
          b.size(arenaX + arenaW + 80, 760);
        } else {
          const endX = curX + 96;
          const endY = Math.max(345, Math.min(480, curY - 16));
          b.ground(endX, endY, 290);
          decoratePlatform(b, worldCfg.biome, endX, endY, 290, rng, [endX + 178]);
          b.coinRow(endX + 40, endY - 24, 3, 38);
          b.goal(endX + 188, endY - 72);
          b.size(endX + 340, 760);
        }

        stages.push(b.build());
      }
      return stages;
    }

    return { biomes, enemyRegistry, worlds, LevelBuilder, registerBiome, registerEnemy, registerBoss, buildWorldStages };
  })();

  // =========================================================================
  // REGISTER 4 BIOMES (with world-specific enemy color palettes!)
  // =========================================================================
  SkywardEngine.registerBiome('meadow', {
    worldName: 'World 1 — Emerald Meadows',
    dotColor: '#22c55e',
    skyProp: 'sun',
    skyTop: '#2563eb', skyMid: '#60a5fa', skyBot: '#dbeafe',
    sunColor: '#fef08a', sunGlow: 'rgba(254, 240, 138, 0.42)',
    hillFar: '#6ee7b7', hillMid: '#34d399', hillNear: '#10b981',
    platTop: '#22c55e', platTopHi: '#4ade80',
    platBody: '#92400e', platBodyDark: '#78350f', bridge: '#d97706',
    particleColor: 'rgba(255,255,255,0.72)', particleMode: 'pollen',
    cloudTop: '#ffffff', cloudBot: '#dbeafe',
    slimeCol: '#22c55e', slimeHi: '#86efac',
    hopperCol: '#f97316', hopperLeg: '#c2410c',
    droneCol: '#a855f7', droneWing: 'rgba(216,180,254,0.85)',
    turretCol: '#dc2626', chargerCol: '#475569', golemCol: '#57534e', golemEye: '#4ade80'
  });

  SkywardEngine.registerBiome('cavern', {
    worldName: 'World 2 — Sunstone Caverns',
    dotColor: '#f59e0b',
    skyProp: 'crystals',
    skyTop: '#451a03', skyMid: '#7c2d12', skyBot: '#c2410c',
    sunColor: '#fdba74', sunGlow: 'rgba(251, 146, 60, 0.34)',
    hillFar: '#57200a', hillMid: '#431407', hillNear: '#290d05',
    platTop: '#f59e0b', platTopHi: '#fcd34d',
    platBody: '#57534e', platBodyDark: '#44403c', bridge: '#a16207',
    particleColor: 'rgba(251,191,36,0.8)', particleMode: 'ember',
    cloudTop: 'rgba(254,215,170,0.22)', cloudBot: 'rgba(154,52,18,0.18)',
    slimeCol: '#ea580c', slimeHi: '#fde047',
    hopperCol: '#dc2626', hopperLeg: '#7f1d1d',
    droneCol: '#f59e0b', droneWing: 'rgba(253,224,71,0.75)',
    turretCol: '#991b1b', chargerCol: '#57534e', golemCol: '#44403c', golemEye: '#fb923c'
  });

  SkywardEngine.registerBiome('glacier', {
    worldName: 'World 3 — Frostpeak Glacier',
    dotColor: '#38bdf8',
    skyProp: 'peaks',
    skyTop: '#0c4a6e', skyMid: '#0284c7', skyBot: '#bae6fd',
    sunColor: '#f0f9ff', sunGlow: 'rgba(186, 230, 253, 0.38)',
    hillFar: '#7dd3fc', hillMid: '#38bdf8', hillNear: '#0284c7',
    platTop: '#e0f2fe', platTopHi: '#ffffff',
    platBody: '#334155', platBodyDark: '#1e293b', bridge: '#0ea5e9',
    particleColor: 'rgba(255,255,255,0.88)', particleMode: 'snow',
    cloudTop: 'rgba(255,255,255,0.84)', cloudBot: 'rgba(186,230,253,0.65)',
    slimeCol: '#06b6d4', slimeHi: '#cffafe',
    hopperCol: '#0284c7', hopperLeg: '#0c4a6e',
    droneCol: '#38bdf8', droneWing: 'rgba(224,242,254,0.88)',
    turretCol: '#0369a1', chargerCol: '#1e3a8a', golemCol: '#475569', golemEye: '#38bdf8'
  });

  SkywardEngine.registerBiome('mars', {
    worldName: 'World 4 — Red Planet Mars',
    dotColor: '#e06d44',
    skyProp: 'twinMoons',
    skyTop: '#3d150c', skyMid: '#8a341b', skyBot: '#d97757',
    sunColor: '#fde68a', sunGlow: 'rgba(251, 146, 60, 0.28)',
    hillFar: '#9a3412', hillMid: '#7c2d12', hillNear: '#5c1f0e',
    platTop: '#ea580c', platTopHi: '#fdba74',
    platBody: '#57200a', platBodyDark: '#3f1507', bridge: '#b45309',
    particleColor: 'rgba(254,215,170,0.68)', particleMode: 'dust',
    cloudTop: 'rgba(253,186,116,0.28)', cloudBot: 'rgba(124,45,18,0.22)',
    slimeCol: '#22c55e', slimeHi: '#bbf7d0',
    hopperCol: '#f97316', hopperLeg: '#7c2d12',
    droneCol: '#38bdf8', droneWing: 'rgba(186,230,253,0.82)',
    turretCol: '#9a3412', chargerCol: '#431407', golemCol: '#451a03', golemEye: '#4ade80'
  });

  SkywardEngine.registerBiome('citadel', {
    worldName: 'World 5 — Obsidian Citadel',
    dotColor: '#a855f7',
    skyProp: 'crescent',
    skyTop: '#090d1f', skyMid: '#1e1b4b', skyBot: '#312e81',
    sunColor: '#e0e7ff', sunGlow: 'rgba(129, 140, 248, 0.38)',
    hillFar: '#1e293b', hillMid: '#172033', hillNear: '#0f172a',
    platTop: '#818cf8', platTopHi: '#c7d2fe',
    platBody: '#334155', platBodyDark: '#1e293b', bridge: '#6366f1',
    particleColor: 'rgba(199,210,254,0.88)', particleMode: 'star',
    cloudTop: 'rgba(199,210,254,0.22)', cloudBot: 'rgba(67,56,202,0.16)',
    slimeCol: '#8b5cf6', slimeHi: '#ddd6fe',
    hopperCol: '#c026d3', hopperLeg: '#701a75',
    droneCol: '#6366f1', droneWing: 'rgba(199,210,254,0.85)',
    turretCol: '#4c1d95', chargerCol: '#312e81', golemCol: '#1e1b4b', golemEye: '#f43f5e'
  });

  SkywardEngine.registerBiome('volcano', {
    worldName: 'World 6 — Dragon Sanctum',
    dotColor: '#ef4444',
    skyProp: 'volcano',
    skyTop: '#190305', skyMid: '#450a0a', skyBot: '#991b1b',
    sunColor: '#fca5a5', sunGlow: 'rgba(239, 68, 68, 0.4)',
    hillFar: '#450a0a', hillMid: '#2b0608', hillNear: '#1c0405',
    platTop: '#ef4444', platTopHi: '#fca5a5',
    platBody: '#292524', platBodyDark: '#1c1917', bridge: '#b91c1c',
    particleColor: 'rgba(251,146,60,0.88)', particleMode: 'ember',
    cloudTop: 'rgba(254,202,202,0.16)', cloudBot: 'rgba(127,29,29,0.2)',
    slimeCol: '#dc2626', slimeHi: '#fca5a5',
    hopperCol: '#ea580c', hopperLeg: '#7c2d12',
    droneCol: '#b91c1c', droneWing: 'rgba(253,186,116,0.78)',
    turretCol: '#7f1d1d', chargerCol: '#292524', golemCol: '#1c1917', golemEye: '#facc15'
  });

  // =========================================================================
  // REGISTER ALL ENEMIES & 6 UNIQUE MULTI-PHASE BOSSES
  // =========================================================================
  SkywardEngine.registerEnemy('slime',   { w: 34, h: 28, hp: 1, speed: 54, gold: 2 });
  SkywardEngine.registerEnemy('hopper',  { w: 34, h: 28, hp: 2, speed: 0,  gold: 3 });
  SkywardEngine.registerEnemy('drone',   { w: 36, h: 28, hp: 2, speed: 58, gold: 3, flyer: true });
  SkywardEngine.registerEnemy('wisp',    { w: 30, h: 30, hp: 2, speed: 46, gold: 3, flyer: true });
  SkywardEngine.registerEnemy('turret',  { w: 36, h: 42, hp: 2, speed: 0,  gold: 4 });
  SkywardEngine.registerEnemy('charger', { w: 42, h: 34, hp: 3, speed: 50, gold: 4 });
  SkywardEngine.registerEnemy('golem',   { w: 48, h: 48, hp: 4, speed: 38, gold: 6 });

  SkywardEngine.registerBoss('boss_slime',  { w: 68, h: 56, hp: 12, speed: 54, gold: 28, maxPhases: 1, canJump: true, title: 'King Slime', subtitle: 'Bouncy Ruler of the Emerald Keep', accent: '#4ade80' });
  SkywardEngine.registerBoss('boss_magma',  { w: 72, h: 68, hp: 18, speed: 46, gold: 38, maxPhases: 2, canJump: false, title: 'Magma Titan', subtitle: 'Molten Colossus of Sunstone Core', accent: '#fb923c' });
  SkywardEngine.registerBoss('boss_frost',  { w: 70, h: 66, hp: 25, speed: 60, gold: 48, maxPhases: 2, canJump: true, title: 'Frost Yeti King', subtitle: 'Savage Warden of Yeti Peak', accent: '#38bdf8' });
  SkywardEngine.registerBoss('boss_alien',  { w: 64, h: 66, hp: 34, speed: 64, gold: 62, maxPhases: 3, flyer: true, title: '???', subtitle: 'A witty chess-playing alien with no name', accent: '#4ade80' });
  SkywardEngine.registerBoss('boss_dragon', { w: 96, h: 68, hp: 58, speed: 76, gold: 110, maxPhases: 4, flyer: true, title: 'Ancient Crimson Dragon', subtitle: 'Sovereign of the Inferno Sanctum', accent: '#ef4444' });

  // =========================================================================
  // DECLARATIVELY BUILD ALL 6 WORLDS (30 LEVELS + 6 MULTI-PHASE BOSSES)
  // =========================================================================
  const SE = SkywardEngine, TS = 32, WH = 760, ARENA_Y = 480;
  const WI = () => Math.floor(currentLevelIndex / 5);
  const nb = (k, o) => SE.registerBiome(k, { ...SE.biomes.meadow, ...o });
  Object.entries({ meadow: 'dirt', cavern: 'brick', glacier: 'ice', mars: 'rock', citadel: 'obsidian', volcano: 'lava' }).forEach(([k, v]) => { SE.biomes[k].tile = v; });
  nb('swamp', { worldName: 'World 7 — Murkwood Bog', dotColor: '#84cc16', tile: 'moss', skyTop: '#14231a', skyMid: '#2f4a2a', skyBot: '#7a9a45', sunColor: '#d9f99d', sunGlow: 'rgba(190,242,100,0.3)', hillFar: '#365314', hillMid: '#2a4010', hillNear: '#1a2e0a', platTop: '#84cc16', platTopHi: '#bef264', platBody: '#3f3a22', platBodyDark: '#2a2616', bridge: '#854d0e', particleColor: 'rgba(190,242,100,0.7)', particleMode: 'pollen', cloudTop: 'rgba(190,242,100,0.14)', cloudBot: 'rgba(54,83,20,0.2)', slimeCol: '#65a30d', slimeHi: '#d9f99d', droneCol: '#a3e635', golemCol: '#3f6212', golemEye: '#fde047' });
  nb('desert', { worldName: 'World 8 — Sunscorch Dunes', dotColor: '#facc15', tile: 'sand', skyTop: '#c2410c', skyMid: '#f59e0b', skyBot: '#fef3c7', sunColor: '#fff7ed', sunGlow: 'rgba(254,243,199,0.55)', hillFar: '#fcd34d', hillMid: '#f59e0b', hillNear: '#d97706', platTop: '#fde68a', platTopHi: '#fffbeb', platBody: '#b45309', platBodyDark: '#92400e', bridge: '#78350f', particleColor: 'rgba(254,243,199,0.75)', particleMode: 'dust', cloudTop: 'rgba(255,251,235,0.4)', cloudBot: 'rgba(253,186,116,0.3)', slimeCol: '#ca8a04', slimeHi: '#fef08a', droneCol: '#0d9488', golemCol: '#a16207', golemEye: '#22d3ee' });
  nb('abyss', { worldName: 'World 9 — Sunken Abyss', dotColor: '#22d3ee', tile: 'coral', skyTop: '#020617', skyMid: '#0c4a6e', skyBot: '#0e7490', sunColor: '#a5f3fc', sunGlow: 'rgba(103,232,249,0.3)', hillFar: '#155e75', hillMid: '#164e63', hillNear: '#083344', platTop: '#2dd4bf', platTopHi: '#99f6e4', platBody: '#1e3a5f', platBodyDark: '#172a46', bridge: '#0891b2', particleColor: 'rgba(165,243,252,0.75)', particleMode: 'snow', cloudTop: 'rgba(103,232,249,0.14)', cloudBot: 'rgba(8,145,178,0.2)', slimeCol: '#14b8a6', slimeHi: '#ccfbf1', droneCol: '#f472b6', golemCol: '#134e4a', golemEye: '#f472b6' });
  nb('void', { worldName: 'World 10 — Starforge Void', dotColor: '#d946ef', tile: 'void', skyProp: 'crescent', skyTop: '#000000', skyMid: '#1a0536', skyBot: '#4a044e', sunColor: '#f5d0fe', sunGlow: 'rgba(217,70,239,0.4)', hillFar: '#2e1065', hillMid: '#1e0a4a', hillNear: '#0f0529', platTop: '#d946ef', platTopHi: '#f0abfc', platBody: '#1e1b4b', platBodyDark: '#0f0c2e', bridge: '#a21caf', particleColor: 'rgba(240,171,252,0.85)', particleMode: 'star', cloudTop: 'rgba(217,70,239,0.15)', cloudBot: 'rgba(88,28,135,0.2)', slimeCol: '#a21caf', slimeHi: '#f5d0fe', droneCol: '#e879f9', golemCol: '#1e1b4b', golemEye: '#f0abfc' });

  Object.entries({ meadow: '#38bdf8', cavern: '#f97316', glacier: '#7dd3fc', mars: '#84cc16', citadel: '#a855f7', volcano: '#ef4444', swamp: '#a3e635', desert: '#d97706', abyss: '#0ea5e9', void: '#d946ef' }).forEach(([k, v]) => { SE.biomes[k].liq = v; });
  SE.registerBoss('boss_knight', { w: 70, h: 92, hp: 220, speed: 32, gold: 120, maxPhases: 3, title: 'Iron Dread Knight', subtitle: 'Unyielding Blade of the Obsidian Citadel', accent: '#a855f7' });
  SE.registerBoss('boss_bog', { w: 78, h: 64, hp: 60, speed: 40, gold: 130, maxPhases: 3, kit: true, walk: 46, title: 'Bog Matriarch', subtitle: 'Toxic Queen of Murkwood', accent: '#84cc16', atk: [['lob', 'summon'], ['lob', 'volley', 'summon'], ['rain', 'lob', 'summon', 'volley']] });
  SE.registerBoss('boss_pharaoh', { w: 76, h: 76, hp: 70, speed: 50, gold: 150, maxPhases: 3, kit: true, flyer: true, title: 'Sand Pharaoh', subtitle: 'Eternal Tyrant of the Dunes', accent: '#facc15', atk: [['volley', 'pillar'], ['pillar', 'summon', 'volley'], ['rain', 'pillar', 'summon', 'wave']] });
  SE.registerBoss('boss_kraken', { w: 104, h: 84, hp: 80, speed: 54, gold: 170, maxPhases: 3, kit: true, flyer: true, title: 'Abyssal Kraken', subtitle: 'Dread Lord of the Trench', accent: '#22d3ee', atk: [['orbs', 'rain'], ['orbs', 'wave', 'summon'], ['rain', 'orbs', 'pillar', 'summon']] });
  SE.registerBoss('boss_void', { w: 92, h: 92, hp: 92, speed: 60, gold: 250, maxPhases: 4, kit: true, flyer: true, title: 'Void Titan', subtitle: 'The Last Star Eater', accent: '#d946ef', atk: [['volley', 'pillar'], ['orbs', 'rain', 'summon'], ['pillar', 'volley', 'wave', 'orbs'], ['pillar', 'rain', 'orbs', 'summon', 'volley']] });
  // Extra attacks + minions for the older bosses so every fight has varied patterns
  Object.entries({ boss_slime: [['summon'], ['slime']], boss_magma: [['rain'], ['hopper']], boss_frost: [['summon', 'rain'], ['wisp']], boss_alien: [['pillar', 'summon'], ['drone']], boss_dragon: [['summon', 'orbs'], ['drone', 'wisp']], boss_knight: [[], ['wisp', 'charger']], boss_bog: [[], ['slime', 'hopper']], boss_pharaoh: [[], ['drone', 'charger']], boss_kraken: [[], ['wisp']], boss_void: [[], ['drone', 'wisp', 'golem']] })
    .forEach(([k, [ex, mins]]) => Object.assign(SE.enemyRegistry[k], { extras: ex, mins }));
  Object.entries({ boss_slime: ['summon', 'ring'], boss_magma: ['rain', 'zone', 'meteor'], boss_frost: ['summon', 'rain', 'ring'], boss_alien: ['pillar', 'summon', 'spiral'], boss_dragon: ['summon', 'orbs', 'meteor', 'spiral'], boss_knight: ['zone', 'ring', 'rain'] }).forEach(([k, v]) => { SE.enemyRegistry[k].extras = v; });
  SE.enemyRegistry.boss_bog.atk = [['lob', 'summon'], ['lob', 'zone', 'summon', 'ring'], ['rain', 'zone', 'lob', 'ring', 'volley']];
  SE.enemyRegistry.boss_pharaoh.atk = [['volley', 'pillar'], ['pillar', 'meteor', 'summon'], ['spiral', 'pillar', 'meteor', 'wave']];
  SE.enemyRegistry.boss_kraken.atk = [['orbs', 'rain'], ['orbs', 'spiral', 'summon'], ['ring', 'orbs', 'pillar', 'zone']];
  SE.enemyRegistry.boss_void.atk = [['volley', 'pillar'], ['orbs', 'meteor', 'ring'], ['spiral', 'pillar', 'wave', 'zone'], ['spiral', 'pillar', 'meteor', 'orbs', 'summon', 'ring']];
  // contact damage in half-hearts (Minecraft style: different entities hit for different amounts)
  Object.entries({ slime: 1, hopper: 2, drone: 2, wisp: 2, turret: 2, charger: 3, golem: 4, boss_slime: 3, boss_magma: 4, boss_frost: 4, boss_alien: 4, boss_knight: 5, boss_dragon: 5, boss_bog: 4, boss_pharaoh: 5, boss_kraken: 5, boss_void: 6 }).forEach(([k, v]) => { SE.enemyRegistry[k].dmg = v; });
  // tough optional enemies (not bosses): annoying ranged/homing/bomber/bruiser types
  Object.entries({
    brute: { w: 56, h: 62, hp: 10, speed: 60, gold: 8, walk: 62, atk: [['wave', 'lob']], dmg: 4, accent: '#ef4444' },
    spitter: { w: 42, h: 44, hp: 7, speed: 0, gold: 7, walk: 26, atk: [['volley', 'lob']], dmg: 2, accent: '#f472b6' },
    warden: { w: 40, h: 40, hp: 8, speed: 40, gold: 9, walk: 0, flyer: true, atk: [['orbs', 'volley']], dmg: 3, accent: '#c084fc' },
    bomber: { w: 46, h: 36, hp: 6, speed: 50, gold: 8, walk: 0, flyer: true, atk: [['meteor', 'rain']], dmg: 3, accent: '#fb923c' }
  }).forEach(([k, v]) => SE.registerEnemy(k, { kit: true, tough: true, mins: [], extras: [], ...v }));
  // sub-bosses: scaled-down world bosses (40% of the world boss HP), optional kills
  Object.entries({ boss_slime: [['lob', 'summon'], 50, ['slime']], boss_magma: [['lob', 'zone'], 44, []], boss_frost: [['volley', 'rain'], 46, []], boss_alien: [['volley', 'orbs'], 0, ['drone']], boss_knight: [['wave', 'lob'], 30, []], boss_dragon: [['volley', 'meteor'], 0, []], boss_bog: [['lob', 'summon'], 42, ['slime']], boss_pharaoh: [['volley', 'pillar'], 0, []], boss_kraken: [['orbs', 'ring'], 0, []], boss_void: [['spiral', 'pillar'], 0, []] }).forEach(([k, [atk, walk, mins]]) => {
    const bs = SE.enemyRegistry[k]; SE.registerEnemy('mini_' + k, { w: Math.round(bs.w * 0.62), h: Math.round(bs.h * 0.62), hp: 10, speed: bs.speed || 40, gold: 12, flyer: !!bs.flyer, kit: true, walk, atk: [atk], mins, extras: [], accent: bs.accent, title: 'Elite ' + bs.title, miniOf: k, dmg: Math.max(3, bs.dmg - 1) });
  });
  const D = b => Math.max(1, Math.round(b * (1 + WI() * 0.05) * 0.9 * 2) / 2);
  const contactDmg = e => Math.min(10, D((SE.enemyRegistry[e.type].dmg || 1) + (e.elite ? 1 : 0)));
  const heartSvg = (() => {
    const H = ['..XX...XX..', '.XXXX.XXXX.', 'XXXXXXXXXXX', 'XXXXXXXXXXX', 'XXXXXXXXXXX', '.XXXXXXXXX.', '..XXXXXXX..', '...XXXXX...', '....XXX....', '.....X.....'], C = {};
    const X = (r, c) => r >= 0 && r < 10 && c >= 0 && c < 11 && H[r][c] === 'X';
    return st => {
      if (C[st]) return C[st]; let o = '';
      for (let r = -1; r <= 10; r++) for (let c = -1; c <= 11; c++) {
        if (X(r, c)) { const on = st === 2 || (st === 1 && c < 5.5), edge = !X(r + 1, c) || !X(r, c + 1), hi = on && ((r === 1 && (c === 1 || c === 2)) || (r === 2 && c === 1)); o += `<rect x="${c + 1}" y="${r + 1}" width="1" height="1" fill="${on ? (hi ? '#ff9a9a' : edge ? '#8f1010' : '#e11d1d') : (edge ? '#1b0505' : '#3a0b0b')}"/>`; }
        else if (X(r - 1, c) || X(r + 1, c) || X(r, c - 1) || X(r, c + 1) || X(r - 1, c - 1) || X(r - 1, c + 1) || X(r + 1, c - 1) || X(r + 1, c + 1)) o += `<rect x="${c + 1}" y="${r + 1}" width="1" height="1" fill="#000"/>`;
      }
      return C[st] = `<svg class="heart-svg" viewBox="0 0 13 12" shape-rendering="crispEdges">${o}</svg>`;
    };
  })();

  // ---- boss attack toolkit ----
  const fy = e => e.floorY || ARENA_Y, bcx = e => e.x + e.w / 2, bcy = e => (e.isFlyer ? e.y : e.y - e.h) + e.h / 2, bacc = e => SE.enemyRegistry[e.type].accent;
  function spawnMinion(boss, type, x, y) {
    const sp = SE.enemyRegistry[type];
    enemies.push({ type, x, y, hp: sp.hp, minion: true, minX: boss.minX, maxX: boss.maxX, ampY: 30, speed: 1.5, alive: true, w: sp.w, h: sp.h, isBoss: false, isFlyer: !!sp.flyer, goldDrop: 1, elite: false, speedMult: 1.1, maxHp: sp.hp, baseY: y, patrolSpeed: sp.speed || 0, vx: sp.speed || 0, vy: 0, dir: boss.dir || 1, timer: 0, state: 'patrol', stateTimer: 1, attackCooldown: 1.8, onGround: true, squish: 0, chargeGlow: 0, alertTimer: 0, hurtTimer: 0, stunTimer: 0, bossPhase: 1, phaseRoarTimer: 0, canJump: false, aboveTimer: 0, quipTimer: 2, retreatTimer: 0 });
    spawnParticles(x + sp.w / 2, y - sp.h / 2, 10, bacc(boss), 140, 4, 60);
  }
  const AO = {
    volley(e, k, P) { const a = Math.atan2(P.y - bcy(e), P.x - bcx(e)), n = 1 + (e.bossPhase || 1) + (WI() > 5 ? 1 : 0); for (let i = 0; i < n; i++) { const d = (i - (n - 1) / 2) * 0.2; projectiles.push({ x: bcx(e), y: bcy(e), vx: Math.cos(a + d) * 190 * k, vy: Math.sin(a + d) * 190 * k, r: 10, life: 3.4, color: bacc(e) }); } },
    rain(e, k) { const n = 3 + (e.bossPhase || 1) + Math.floor(k * 2); for (let i = 0; i < n; i++) projectiles.push({ x: e.minX + 40 + Math.random() * (e.maxX - e.minX - 80), y: fy(e) - 390 - i * 38, vx: 0, vy: 200 * k, r: 11, life: 3.2, color: bacc(e) }); },
    lob(e, k, P) { projectiles.push({ x: bcx(e), y: bcy(e) - 20, vx: (P.x - bcx(e)) * 0.85, vy: -400, g: 520, r: 12, life: 3, color: bacc(e) }); },
    summon(e) { const mins = SE.enemyRegistry[e.type].mins; if (!mins.length || enemies.filter(m => m.minion && m.alive).length >= 3) return; const t = mins[Math.floor(Math.random() * mins.length)], f = SE.enemyRegistry[t].flyer, x = Math.max(e.minX, Math.min(e.maxX - 40, bcx(e) + (Math.random() < 0.5 ? -110 : 110))); spawnMinion(e, t, x, f ? fy(e) - 140 : fy(e)); AudioSys.bossRoar(); },
    wave(e, k) { const s = 200 * k; shakeMag = 7; AudioSys.golemSlam(); shockwaves.push({ x: bcx(e) - 16, y: fy(e), vx: -s, life: 1.5 }, { x: bcx(e) + 16, y: fy(e), vx: s, life: 1.5 }); },
    pillar(e, k, P) { const n = 1 + Math.floor((e.bossPhase || 1) / 2); for (let i = 0; i < n; i++) { const bm = spawnBeam(P.x + (i ? (i % 2 ? 1 : -1) * 120 * i : 0), bacc(e), 54, 1.25); bm.hurt = true; bm.arm = Math.max(0.55, 0.85 - WI() * 0.03); } },
    orbs(e, k) { const n = 1 + ((e.bossPhase || 1) > 2 ? 1 : 0); for (let i = 0; i < n; i++) projectiles.push({ x: bcx(e), y: bcy(e), vx: (i ? 90 : -90), vy: -120, home: 1.5 + k * 0.4, r: 12, life: 4.5, color: bacc(e) }); }
  };
  Object.assign(AO, {
    ring(e, k) { const n = 10 + (e.bossPhase || 1) * 2, o = Math.random() * 6; AudioSys.bossRoar(); spawnRing(bcx(e), bcy(e), 120, bacc(e), 5, 0.5); for (let i = 0; i < n; i++) { const a = o + i / n * 6.283; projectiles.push({ x: bcx(e), y: bcy(e), vx: Math.cos(a) * 150 * k, vy: Math.sin(a) * 150 * k, r: 9, life: 3, color: bacc(e) }); } },
    spiral(e, k) { for (let i = 0; i < 16; i++) delayed.push({ t: i * 0.08, fn: () => { if (!e.alive) return; const a = i * 0.7; AudioSys.shoot(); projectiles.push({ x: bcx(e), y: bcy(e), vx: Math.cos(a) * 170 * k, vy: Math.sin(a) * 170 * k, r: 8, life: 3.2, color: bacc(e) }); } }); },
    meteor(e, k) { const n = 3 + (e.bossPhase || 1), lo = e.isBoss ? e.minX : bcx(e) - 220, hi = e.isBoss ? e.maxX : bcx(e) + 220; for (let i = 0; i < n; i++) { const x = lo + 30 + Math.random() * (hi - lo - 60); spawnBeam(x, bacc(e), 22, 0.75); delayed.push({ t: 0.75 + i * 0.12, fn: () => { projectiles.push({ x: x - 60, y: fy(e) - 500, vx: 60, vy: 460 * k, r: 14, life: 2.2, color: '#fb923c', dmg: 4 }); } }); } },
    zone(e, k, P) { const ph = e.bossPhase || 1, n = 1 + (ph > 1 ? 1 : 0) + (ph > 2 ? 1 : 0); for (let i = 0; i < n; i++) hazards.push({ x: P.x - 50 + (i - (n - 1) / 2) * 190, w: 100, y: fy(e), warn: 0.9, life: 4, maxLife: 4, color: bacc(e) }); }
  });
  function bossKit(e, dt, P) {
    const sp = SE.enemyRegistry[e.type], ph = e.bossPhase || 1, wi = WI(), k = 1 + wi * 0.08;
    e.dir = P.x < bcx(e) ? -1 : 1;
    if (sp.flyer) { const tx = e.minX + (Math.sin(e.timer * (0.7 + ph * 0.2)) * 0.5 + 0.5) * (e.maxX - e.minX - e.w), ty = (e.isBoss ? 290 : (e.homeY = e.homeY ?? e.y)) + Math.sin(e.timer * (1.5 + ph * 0.25)) * (e.isBoss ? 70 : 26); e.x += (tx - e.x) * Math.min(1, dt * 2.6); e.y += (ty - e.y) * Math.min(1, dt * 2.6); }
    else if (!(e.tele > 0)) e.x = Math.max(e.minX, Math.min(e.maxX - e.w, e.x + e.dir * sp.walk * k * dt));
    if (e.tele > 0) { e.tele -= dt; if (e.tele <= 0) { AO[e.pend](e, k, P); AudioSys.shoot(); e.attackCooldown = Math.max(0.9, 2.5 - ph * 0.3 - wi * 0.05); } }
    else { e.attackCooldown -= dt; if (e.attackCooldown <= 0) { const list = sp.atk[Math.min(ph, sp.atk.length) - 1]; e.atkIdx = (e.atkIdx || 0) + 1; e.pend = list[e.atkIdx % list.length]; e.tele = 0.6; AudioSys.alert(); if (e.isBoss || sp.miniOf) addPopup(bcx(e), e.y - 34, e.pend.toUpperCase() + '!', sp.accent); } }
  }
  function bossExtras(e, dt, P) {
    const sp = SE.enemyRegistry[e.type];
    if (Math.random() < 0.4 && particles.length < 160) particles.push({ x: bcx(e) + (Math.random() - 0.5) * e.w, y: bcy(e) + Math.random() * e.h * 0.4, vx: (Math.random() - 0.5) * 24, vy: -30 - Math.random() * 40, size: 2.4, color: bacc(e), life: 0.7, maxLife: 0.7, g: -20 }); if (!sp.extras || !sp.extras.length || (e.phaseRoarTimer || 0) > 0) return;
    e.exCd = (e.exCd ?? 6) - dt;
    if (e.exCd <= 0) { e.exCd = Math.max(3.5, 9 - (e.bossPhase || 1) - WI() * 0.35); e.exN = (e.exN || 0) + 1; const op = sp.extras[e.exN % sp.extras.length]; AO[op](e, 1 + WI() * 0.08, P); addPopup(bcx(e), e.y - (e.isFlyer ? 14 : e.h + 14), op.toUpperCase() + '!', sp.accent); }
  }
  function knightAI(e, dt, distX, P) {
    const ph = e.bossPhase || 1, wi = WI(), k = 1 + wi * 0.08, st = e.state;
    if (st === 'swing' || st === 'stab' || st === 'beam' || st === 'summon') {
      e.swT += dt; const T = e.swT;
      if (st === 'swing') { if (T > 0.85 && T < 1.2) { if (!e.fx) { e.fx = 1; AudioSys.golemSlam(); shakeMag = 5; } if (overlap(player.x, player.y, player.w, player.h, e.dir > 0 ? e.x + e.w : e.x - 110, e.y - e.h - 12, 110, e.h + 12)) damagePlayer(D(6), e.dir * 260); } if (T > 1.7) e.state = 'patrol'; }
      else if (st === 'stab') { if (T > 0.9 && !e.fx) { e.fx = 1; shakeMag = 11; AudioSys.golemSlam(); const s = 190 * k; shockwaves.push({ x: bcx(e) - 20, y: e.y, vx: -s, life: 1.4 }, { x: bcx(e) + 20, y: e.y, vx: s, life: 1.4 }); if (ph > 1) AO.rain(e, k); } if (T > 1.6) e.state = 'patrol'; }
      else if (st === 'beam') { if (T > 0.7 && !e.fx) { e.fx = 1; AudioSys.shoot(); const v = e.dir * (210 + ph * 25) * k; projectiles.push({ x: bcx(e) + e.dir * 50, y: e.y - 24, vx: v, vy: 0, r: 13, life: 3, color: '#a855f7', shape: 'slash', dmg: 4 }); if (ph > 1) projectiles.push({ x: bcx(e) + e.dir * 50, y: e.y - 72, vx: v * 0.9, vy: 0, r: 13, life: 3, color: '#e879f9', shape: 'slash', dmg: 4 }); } if (T > 1.3) e.state = 'patrol'; }
      else if (T > 0.8 && !e.fx) { e.fx = 1; AO.summon(e); AO.summon(e); }
      else if (st === 'summon' && T > 1.6) e.state = 'patrol';
      if (e.state === 'patrol') e.attackCooldown = Math.max(1.1, 2.7 - ph * 0.3 - wi * 0.04);
      return;
    }
    e.dir = distX < 0 ? -1 : 1; e.x = Math.max(e.minX, Math.min(e.maxX - e.w, e.x + e.dir * (30 + ph * 6) * dt));
    e.attackCooldown -= dt;
    if (e.attackCooldown <= 0) { const near = Math.abs(distX) < 140, pool = near ? ['swing', 'swing', 'stab'] : ph > 1 ? ['beam', 'stab', 'summon', 'beam'] : ['beam', 'stab']; e.state = pool[Math.floor(Math.random() * pool.length)]; e.swT = 0; e.fx = 0; AudioSys.alert(); }
  }

  // ---- boss art ----
  const _mixCache = Object.create(null);
  const _glowCache = Object.create(null);
  let frameTime = 0;
  function _getGlowSprite(c) {
    let sp = _glowCache[c];
    if (sp) return sp;
    sp = document.createElement('canvas');
    sp.width = 64; sp.height = 64;
    const gc = sp.getContext('2d');
    const g = gc.createRadialGradient(32, 32, 1, 32, 32, 32);
    g.addColorStop(0, c); g.addColorStop(1, 'rgba(0,0,0,0)');
    gc.fillStyle = g; gc.fillRect(0, 0, 64, 64);
    return (_glowCache[c] = sp);
  }
  const G = (x0, y0, x1, y1, a, b) => {
    const k = a + '|' + b;
    let m = _mixCache[k];
    if (m) return m;
    const ma = /^#([0-9a-f]{6})$/i.exec(a), mb = /^#([0-9a-f]{6})$/i.exec(b);
    if (ma && mb) {
      const na = parseInt(ma[1], 16), nb = parseInt(mb[1], 16);
      const r = (((na >> 16) * 0.58 + (nb >> 16) * 0.42) | 0);
      const g = ((((na >> 8) & 255) * 0.58 + ((nb >> 8) & 255) * 0.42) | 0);
      const bl = (((na & 255) * 0.58 + (nb & 255) * 0.42) | 0);
      m = `rgb(${r},${g},${bl})`;
    } else m = a;
    return (_mixCache[k] = m);
  };
  const _shadeCache = Object.create(null);
  function _parseHex(c) {
    const m = /^#([0-9a-f]{6})$/i.exec(c);
    return m ? parseInt(m[1], 16) : -1;
  }
  const LT = (c, a = 0.5) => {
    const k = 'L|' + c + '|' + a;
    if (_shadeCache[k]) return _shadeCache[k];
    const n = _parseHex(c);
    if (n < 0) return c;
    const f = v => Math.min(255, Math.round(v + (255 - v) * a));
    return (_shadeCache[k] = `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`);
  };
  const DK = (c, a = 0.32) => {
    const k = 'D|' + c + '|' + a;
    if (_shadeCache[k]) return _shadeCache[k];
    const n = _parseHex(c);
    if (n < 0) return c;
    const f = v => Math.max(0, Math.round(v * (1 - a)));
    return (_shadeCache[k] = `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`);
  };
  const OL = (w = 2.6) => { ctx.strokeStyle = 'rgba(12,8,26,0.92)'; ctx.lineWidth = w; ctx.stroke(); };
  const GLOW = (x, y, r, c, a = 0.4) => {
    const ga = ctx.globalAlpha;
    ctx.globalAlpha = ga * a;
    ctx.drawImage(_getGlowSprite(c), x - r, y - r, r * 2, r * 2);
    ctx.globalAlpha = ga;
  };
  const POLY = (pts, fill, ow = 2.6) => {
    ctx.fillStyle = fill; ctx.beginPath();
    for (let i = 0; i < pts.length; i++) i ? ctx.lineTo(pts[i][0], pts[i][1]) : ctx.moveTo(pts[i][0], pts[i][1]);
    ctx.closePath(); ctx.fill(); if (ow) OL(ow);
  };
  const ELL = (x, y, rx, ry, fill, ow = 2.6, rot = 0) => {
    ctx.fillStyle = fill; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot, 0, 6.2832);
    ctx.fill(); if (ow) OL(ow);
  };
  const RRECT = (x, y, w, h, r, fill, ow = 2.6) => {
    const rr = Math.min(r, w * 0.5, h * 0.5);
    ctx.fillStyle = fill; ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y); ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr); ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr); ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath(); ctx.fill(); if (ow) OL(ow);
  };
  const EYE = (x, y, r, c, d, angry = 0) => {
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fill();
    OL(Math.max(1.4, r * 0.22));
    const ix = x + d * r * 0.26, iy = y + r * 0.04;
    ctx.fillStyle = '#0f172a'; ctx.beginPath(); ctx.arc(ix, iy, r * 0.48, 0, 6.2832); ctx.fill();
    if (r >= 4.5) { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(ix - r * 0.18, iy - r * 0.18, Math.max(1, r * 0.18), 0, 6.2832); ctx.fill(); }
    if (angry > 0.7) {
      ctx.strokeStyle = 'rgba(12,8,26,0.9)'; ctx.lineWidth = Math.max(1.8, r * 0.28);
      ctx.beginPath(); ctx.moveTo(x - r * 0.8, y - r * 0.65); ctx.lineTo(x + r * 0.8, y - r * 0.92); ctx.stroke();
    }
  };
  const SHADOW = (cx, y, rx, ry = 5) => {
    ctx.fillStyle = 'rgba(9,6,20,0.32)'; ctx.beginPath(); ctx.ellipse(cx, y + 1, rx, ry, 0, 0, 6.2832); ctx.fill();
  };

  function drawKnight(e, cx) {
    const d = e.dir, y = e.y, t = e.timer, T = e.swT || 0, st = e.state;
    const moving = st === 'patrol' || st === 'walk';
    const hurt = e.hurtTimer > 0;
    const bob = moving ? Math.abs(Math.sin(t * 7)) * -2.5 : Math.sin(t * 3.2) * 1.6;
    const step = moving ? Math.sin(t * 7) * 5.5 : 0;
    const capeWave = Math.sin(t * (moving ? 9 : 3.5)) * (moving ? 9 : 5);
    const lean = hurt ? -d * 0.1 : (st === 'swing' && T >= 0.85 && T < 1.2) ? d * 0.08 : (moving ? d * 0.03 : 0);

    // Contact shadow
    ctx.fillStyle = 'rgba(0,0,0,0.32)'; ctx.beginPath(); ctx.ellipse(cx, y, 30, 5, 0, 0, 6.283); ctx.fill();
    ctx.save(); ctx.translate(cx, y); ctx.rotate(lean); ctx.translate(-cx, -y);

    // Billowing cape
    ctx.fillStyle = '#2e1065';
    ctx.beginPath(); ctx.moveTo(cx - d * 16, y - 78 + bob); ctx.lineTo(cx - d * 54 - capeWave, y - 6); ctx.lineTo(cx - d * 12, y - 14); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#4c1d95';
    ctx.beginPath(); ctx.moveTo(cx - d * 16, y - 78 + bob); ctx.lineTo(cx - d * 42 - capeWave * 0.7, y - 22); ctx.lineTo(cx - d * 14, y - 20); ctx.closePath(); ctx.fill();

    // Legs & grounded boots
    ctx.fillStyle = '#1e1b4b';
    ctx.fillRect(cx - 25 + step, y - 27, 22, 27); ctx.fillRect(cx + 3 - step, y - 27, 22, 27);
    ctx.fillStyle = '#312e81';
    ctx.fillRect(cx - 23 + step, y - 25, 16, 20); ctx.fillRect(cx + 5 - step, y - 25, 16, 20);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(cx - 27 + step, y - 9, 26, 9); ctx.fillRect(cx + 1 - step, y - 9, 26, 9);
    ctx.fillStyle = '#475569';
    ctx.fillRect(cx - 25 + step, y - 8, 18, 2); ctx.fillRect(cx + 3 - step, y - 8, 18, 2);

    // Armored torso with crisp outline & two-tone bevel
    ctx.fillStyle = '#0f172a'; ctx.fillRect(cx - 32, y - 82 + bob, 64, 62);
    ctx.fillStyle = '#475569'; ctx.fillRect(cx - 30, y - 80 + bob, 60, 58);
    ctx.fillStyle = '#64748b'; ctx.fillRect(cx - 28, y - 78 + bob, 56, 24);
    ctx.fillStyle = '#94a3b8'; ctx.fillRect(cx - 26, y - 78 + bob, 52, 8);
    // Shoulder pauldrons
    ctx.fillStyle = '#0f172a'; ctx.fillRect(cx - 38, y - 86 + bob, 26, 20); ctx.fillRect(cx + 12, y - 86 + bob, 26, 20);
    ctx.fillStyle = '#94a3b8'; ctx.fillRect(cx - 36, y - 84 + bob, 22, 16); ctx.fillRect(cx + 14, y - 84 + bob, 22, 16);
    ctx.fillStyle = '#cbd5e1'; ctx.fillRect(cx - 34, y - 82 + bob, 18, 4); ctx.fillRect(cx + 16, y - 82 + bob, 18, 4);
    // Purple cross emblem
    ctx.fillStyle = '#a855f7'; ctx.fillRect(cx - 5, y - 66 + bob, 10, 30); ctx.fillRect(cx - 14, y - 54 + bob, 28, 8);
    ctx.fillStyle = '#d8b4fe'; ctx.fillRect(cx - 2, y - 64 + bob, 4, 24);
    // Chest rivets & waist belt buckle
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(cx - 24, y - 70 + bob, 3, 3); ctx.fillRect(cx + 21, y - 70 + bob, 3, 3);
    ctx.fillStyle = '#1e293b'; ctx.fillRect(cx - 30, y - 30 + bob, 60, 6);
    ctx.fillStyle = '#facc15'; ctx.fillRect(cx - 6, y - 31 + bob, 12, 8);
    ctx.fillStyle = '#78350f'; ctx.fillRect(cx - 3, y - 29 + bob, 6, 4);

    // Helmet & visor
    ctx.fillStyle = '#0f172a'; ctx.fillRect(cx - 20, y - 112 + bob, 40, 34);
    ctx.fillStyle = '#64748b'; ctx.fillRect(cx - 18, y - 110 + bob, 36, 30);
    ctx.fillStyle = '#94a3b8'; ctx.fillRect(cx - 16, y - 108 + bob, 32, 6);
    ctx.fillStyle = '#facc15'; ctx.fillRect(cx - 18, y - 110 + bob, 36, 3);
    ctx.fillStyle = '#0f172a'; ctx.fillRect(cx + d * 2 - 14, y - 98 + bob, 28, 7);
    ctx.fillStyle = '#475569'; ctx.fillRect(cx + d * 2 - 12, y - 89 + bob, 4, 6); ctx.fillRect(cx + d * 2 + 8, y - 89 + bob, 4, 6);
    const eyeHot = st !== 'patrol' || hurt;
    ctx.fillStyle = eyeHot ? '#fef08a' : '#f43f5e';
    ctx.fillRect(cx + d * 5 - 9, y - 97 + bob, 6, 4); ctx.fillRect(cx + d * 5 + 3, y - 97 + bob, 6, 4);

    // Plume
    const plume = Math.sin(t * 6.5) * 4;
    ctx.fillStyle = '#7e22ce';
    ctx.beginPath(); ctx.moveTo(cx - d * 4, y - 110 + bob); ctx.lineTo(cx - d * 28 - plume, y - 126 + bob); ctx.lineTo(cx + d * 4, y - 116 + bob); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#c084fc';
    ctx.beginPath(); ctx.moveTo(cx - d * 4, y - 112 + bob); ctx.lineTo(cx - d * 22 - plume * 0.7, y - 123 + bob); ctx.lineTo(cx + d * 2, y - 116 + bob); ctx.closePath(); ctx.fill();

    // Greatsword with full state animations
    let ang = 0.7 + Math.sin(t * 3.2) * 0.08 + (moving ? Math.sin(t * 7) * 0.1 : 0);
    if (st === 'swing') ang = T < 0.85 ? -0.3 - (T / 0.85) * 1.9 : T < 1.2 ? -2.2 + ((T - 0.85) / 0.35) * 3.3 : 1.1;
    else if (st === 'stab') ang = T < 0.9 ? -0.5 - (T / 0.9) * 1.6 : 1.55;
    else if (st === 'beam') ang = -0.9 + Math.sin(t * 25) * 0.04;
    else if (st === 'summon') ang = -1.5 + Math.sin(t * 14) * 0.06;

    ctx.save(); ctx.translate(cx + d * 28, y - 62 + bob); ctx.scale(d, 1); ctx.rotate(ang);
    if (st !== 'patrol' && T < 0.85) { ctx.fillStyle = 'rgba(232,121,249,0.34)'; ctx.fillRect(2, -11, 124, 22); }
    if (st === 'swing' && T >= 0.85 && T < 1.15) {
      ctx.strokeStyle = 'rgba(255,255,255,0.65)'; ctx.lineWidth = 10;
      ctx.beginPath(); ctx.arc(0, 0, 108, -0.7, 0.15); ctx.stroke();
    }
    ctx.fillStyle = '#0f172a'; ctx.fillRect(3, -6, 102, 12);
    ctx.fillStyle = '#cbd5e1'; ctx.fillRect(4, -5, 100, 10);
    ctx.fillStyle = '#e2e8f0'; ctx.fillRect(4, -5, 100, 5);
    ctx.beginPath(); ctx.moveTo(104, -6); ctx.lineTo(124, 0); ctx.lineTo(104, 6); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillRect(8, -2, 92, 2);
    ctx.fillStyle = '#0f172a'; ctx.fillRect(-1, -13, 10, 26);
    ctx.fillStyle = '#facc15'; ctx.fillRect(0, -12, 8, 24);
    ctx.fillStyle = '#fef08a'; ctx.fillRect(1, -10, 3, 20);
    ctx.fillStyle = '#78350f'; ctx.fillRect(-14, -3, 14, 6);
    ctx.restore();

    ctx.restore();
  }

  function drawKit(e, cx, cy) {
    const t = e.timer, d = e.dir, tl = e.tele > 0, A = bacc(e), hurt = e.hurtTimer > 0;
    const moving = Math.abs(e.vx || 0) > 4;
    if (tl) { ctx.fillStyle = A; ctx.globalAlpha = 0.22 + 0.18 * Math.sin(t * 36); ctx.beginPath(); ctx.arc(cx, cy, e.w * 0.72, 0, 6.283); ctx.fill(); ctx.globalAlpha = 1; }
    if (e.type === 'boss_bog') {
      const sq = Math.sin(t * (moving ? 9 : 4)) * (moving ? 3.5 : 2) + (tl ? -4 : 0);
      const bx = e.y;
      ctx.fillStyle = 'rgba(0,0,0,0.32)'; ctx.beginPath(); ctx.ellipse(cx, bx, 38, 5, 0, 0, 6.283); ctx.fill();
      // Grounded flush bottom at e.y
      ctx.fillStyle = '#1a2e05'; ctx.beginPath(); ctx.ellipse(cx, bx - 29 + sq * 0.5, 42 + sq * 0.6, 29 - sq * 0.5, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#365314'; ctx.beginPath(); ctx.ellipse(cx, bx - 29 + sq * 0.5, 39 + sq * 0.5, 27 - sq * 0.5, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#4d7c0f'; ctx.beginPath(); ctx.ellipse(cx, bx - 35 + sq * 0.5, 33, 19 - sq * 0.3, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#65a30d'; ctx.fillRect(cx - 22, bx - 46 + sq * 0.5, 24, 6);
      // Leaf tuft & fang teeth
      ctx.fillStyle = '#14532d'; ctx.fillRect(cx - 24, bx - 10, 12, 6); ctx.fillRect(cx + 12, bx - 10, 12, 6);
      ctx.fillStyle = '#fef9c3'; ctx.fillRect(cx - 14, bx - 25 + sq * 0.4, 4, 4); ctx.fillRect(cx + 10, bx - 25 + sq * 0.4, 4, 4);
      // Glowing bog spots
      ctx.fillStyle = tl ? '#fef08a' : '#bef264';
      [[-20, -30], [10, -40], [20, -22], [-4, -17]].forEach(([a, b]) => ctx.fillRect(cx + a, bx + b + sq * 0.4, 6, 6));
      // Stalk eyes
      ctx.fillStyle = '#1a2e05'; ctx.beginPath(); ctx.arc(cx - 16, bx - 54 + sq, 11, 0, 6.283); ctx.arc(cx + 16, bx - 54 + sq, 11, 0, 6.283); ctx.fill();
      ctx.fillStyle = hurt ? '#fff' : '#fef08a'; ctx.beginPath(); ctx.arc(cx - 16, bx - 54 + sq, 8.5, 0, 6.283); ctx.arc(cx + 16, bx - 54 + sq, 8.5, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#0f172a'; ctx.fillRect(cx - 16 + d * 3 - 2, bx - 58 + sq, 5, 8); ctx.fillRect(cx + 16 + d * 3 - 2, bx - 58 + sq, 5, 8);
      // Mouth (opens wide on telegraph)
      ctx.fillStyle = '#1a2e05'; ctx.fillRect(cx - 22, bx - 25 + sq * 0.4, 44, tl ? 16 : 6);
      if (tl) { ctx.fillStyle = '#a3e635'; ctx.fillRect(cx - 18, bx - 21 + sq * 0.4, 36, 4); }
      // Swaying toxic reeds
      ctx.strokeStyle = '#a3e635'; ctx.lineWidth = 3;
      [-14, 0, 14].forEach(o => { ctx.beginPath(); ctx.moveTo(cx + o, bx - 58 + sq); ctx.lineTo(cx + o + Math.sin(t * 3.5 + o) * 6, bx - 78 + sq); ctx.stroke(); });
    } else if (e.type === 'boss_pharaoh') {
      const hov = Math.sin(t * 3.4) * 3.5;
      const cy2 = cy + hov;
      // Robe with dark border
      ctx.fillStyle = '#0f172a'; ctx.beginPath(); ctx.moveTo(cx - 36, cy2 - 20); ctx.lineTo(cx - 42, cy2 + 38); ctx.lineTo(cx + 42, cy2 + 38); ctx.lineTo(cx + 36, cy2 - 20); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#1e3a8a'; ctx.beginPath(); ctx.moveTo(cx - 34, cy2 - 18); ctx.lineTo(cx - 40, cy2 + 36); ctx.lineTo(cx + 40, cy2 + 36); ctx.lineTo(cx + 34, cy2 - 18); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#2563eb'; ctx.fillRect(cx - 14, cy2 + 12, 28, 22);
      // Gold collar & cobra uraeus crest on forehead
      ctx.fillStyle = '#facc15'; ctx.fillRect(cx - 26, cy2 + 8, 52, 5);
      ctx.fillStyle = '#22d3ee'; ctx.fillRect(cx - 4, cy2 + 9, 8, 3);
      ctx.fillStyle = '#facc15'; ctx.fillRect(cx - 3, cy2 - 42, 6, 9);
      ctx.fillStyle = '#ef4444'; ctx.fillRect(cx - 2, cy2 - 39, 4, 3);
      // Striped nemes headdress
      ctx.fillStyle = '#0f172a'; ctx.fillRect(cx - 34, cy2 - 38, 68, 25);
      ctx.fillStyle = '#facc15'; ctx.fillRect(cx - 32, cy2 - 36, 64, 21);
      ctx.fillStyle = '#1e40af'; for (let i = -28; i < 30; i += 12) ctx.fillRect(cx + i, cy2 - 36, 5, 21);
      // Golden mask face
      ctx.fillStyle = '#0f172a'; ctx.fillRect(cx - 22, cy2 - 32, 44, 44);
      ctx.fillStyle = '#fde68a'; ctx.fillRect(cx - 20, cy2 - 30, 40, 40);
      ctx.fillStyle = '#fef3c7'; ctx.fillRect(cx - 18, cy2 - 28, 36, 8);
      ctx.fillStyle = '#0f172a'; ctx.fillRect(cx + d * 2 - 14, cy2 - 18, 10, 6); ctx.fillRect(cx + d * 2 + 4, cy2 - 18, 10, 6);
      ctx.fillStyle = tl ? '#ef4444' : '#22d3ee'; ctx.fillRect(cx + d * 2 - 12, cy2 - 17, 6, 4); ctx.fillRect(cx + d * 2 + 6, cy2 - 17, 6, 4);
      // Pharaoh beard & floating gauntlets
      ctx.fillStyle = '#1e40af'; ctx.fillRect(cx - 4, cy2 + 10, 8, 22);
      ctx.fillStyle = '#facc15'; ctx.fillRect(cx - 2, cy2 + 14, 4, 3); ctx.fillRect(cx - 2, cy2 + 22, 4, 3);
      const handLift = tl ? -12 : Math.sin(t * 3.5) * 6;
      ctx.fillStyle = '#0f172a'; ctx.fillRect(cx - 42, cy2 + 6 + handLift, 16, 22); ctx.fillRect(cx + 26, cy2 + 6 - (tl ? handLift * -1 : handLift), 16, 22);
      ctx.fillStyle = '#facc15'; ctx.fillRect(cx - 40, cy2 + 8 + handLift, 12, 18); ctx.fillRect(cx + 28, cy2 + 8 - (tl ? handLift * -1 : handLift), 12, 18);
    } else if (e.type === 'boss_kraken') {
      const hov = Math.sin(t * 2.8) * 3;
      const cy2 = cy + hov;
      // Tentacles with darker outer stroke + bright inner curve
      for (let i = 0; i < 6; i++) {
        const bx = cx - 40 + i * 16;
        const w1 = Math.sin(t * 3.6 + i) * 14 + (tl ? (i < 3 ? -8 : 8) : 0);
        const w2 = Math.sin(t * 3.6 + i * 1.9) * 20;
        ctx.strokeStyle = '#083344'; ctx.lineWidth = 11; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(bx, cy2 + 14); ctx.quadraticCurveTo(bx + w1, cy2 + 40, bx + w2, cy2 + 62); ctx.stroke();
        ctx.strokeStyle = '#0e7490'; ctx.lineWidth = 7;
        ctx.beginPath(); ctx.moveTo(bx, cy2 + 14); ctx.quadraticCurveTo(bx + w1, cy2 + 40, bx + w2, cy2 + 62); ctx.stroke();
        // Tentacle sucker dots
        ctx.fillStyle = '#a5f3fc'; ctx.fillRect(bx + w1 * 0.45 - 2, cy2 + 30, 3, 3); ctx.fillRect(bx + w2 * 0.65 - 2, cy2 + 46, 3, 3);
      }
      ctx.lineCap = 'butt';
      // Dome mantle
      ctx.fillStyle = '#083344'; ctx.beginPath(); ctx.ellipse(cx, cy2 - 6, 54, 42, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#06b6d4'; ctx.beginPath(); ctx.ellipse(cx, cy2 - 6, 51, 39, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#22d3ee'; ctx.beginPath(); ctx.ellipse(cx - 8, cy2 - 14, 40, 22, -0.15, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#a5f3fc'; ctx.beginPath(); ctx.ellipse(cx - 12, cy2 - 22, 22, 9, -0.3, 0, 6.283); ctx.fill();
      // Giant eye
      ctx.fillStyle = '#0f172a'; ctx.beginPath(); ctx.arc(cx + d * 8, cy2 - 2, 17, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(cx + d * 8, cy2 - 2, 14.5, 0, 6.283); ctx.fill();
      ctx.fillStyle = tl ? '#ef4444' : '#7c3aed'; ctx.beginPath(); ctx.arc(cx + d * 11, cy2 - 2, 8, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#000'; ctx.fillRect(cx + d * 11 - 2, cy2 - 10, 4, 16);
      ctx.fillStyle = '#fff'; ctx.fillRect(cx + d * 6, cy2 - 8, 4, 4);
    } else {
      // boss_void
      const pulse = Math.sin(t * 3.8) * 4;
      ctx.fillStyle = 'rgba(217,70,239,0.22)'; ctx.beginPath(); ctx.arc(cx, cy, 62 + pulse, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#0a0014'; ctx.beginPath(); ctx.arc(cx, cy, 42, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#1e0b36'; ctx.beginPath(); ctx.arc(cx, cy, 35, 0, 6.283); ctx.fill();
      ctx.strokeStyle = '#e879f9'; ctx.lineWidth = 4;
      for (let i = 0; i < 6; i++) { const a = t * (tl ? 3.2 : 1.7) + i * 1.047; ctx.beginPath(); ctx.arc(cx, cy, 54, a, a + 0.52); ctx.stroke(); }
      ctx.strokeStyle = '#a855f7'; ctx.lineWidth = 2.5;
      for (let i = 0; i < 4; i++) { const a = -t * 1.2 + i * 1.57; ctx.beginPath(); ctx.arc(cx, cy, 46, a, a + 0.65); ctx.stroke(); }
      ctx.fillStyle = tl ? '#ef4444' : '#f0abfc'; ctx.beginPath(); ctx.ellipse(cx + d * 5, cy, 22, 13 + Math.sin(t * 2.4) * 2.5, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(cx + d * 9, cy, tl ? 8.5 : 7, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.fillRect(cx + d * 6, cy - 6, 4, 4);
      // Orbiting void shards
      ctx.fillStyle = '#e879f9';
      for (let i = 0; i < 4; i++) {
        const sa = t * 2.1 + i * 1.57;
        ctx.fillRect(cx + Math.cos(sa) * 48 - 3, cy + Math.sin(sa) * 26 - 3, 6, 6);
      }
    }
  }
  function drawBossArt(e, cx, top) {
    const t = e.timer, d = e.dir, A = bacc(e), cy = top + e.h / 2, ph = e.bossPhase || 1;
    const hot = e.tele > 0 || ['swing', 'stab', 'beam', 'summon', 'windup'].includes(e.state);
    if (!e.isFlyer) SHADOW(cx, e.y, e.w * 0.66, 7);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    if (e.type === 'boss_knight') return drawKnight(e, cx);
    GLOW(cx, cy, e.w * (hot ? 1.18 : 0.88), A, hot ? 0.5 : 0.24);
    const y = e.y;

    if (e.type === 'boss_slime') {
      const air = !e.onGround;
      const wob = Math.sin(t * 5.2) * 0.055;
      const sx = (air ? 0.88 : 1.05) + wob, sy = (air ? 1.15 : 0.95) - wob;
      const cb = Math.sin(t * 4.5) * 4;
      ctx.save(); ctx.translate(cx, y); ctx.scale(sx, sy);
      // Royal velvet cape behind dome
      POLY([[-32, -24], [-54 - cb, -2], [-42, -6], [-28, -2]], '#991b1b', 2.2);
      POLY([[32, -24], [54 + cb, -2], [42, -6], [28, -2]], '#991b1b', 2.2);
      // Main translucent-feel slime dome
      ctx.fillStyle = '#16a34a';
      ctx.beginPath(); ctx.moveTo(-48, 0); ctx.bezierCurveTo(-56, -86, 56, -86, 48, 0); ctx.closePath(); ctx.fill(); OL(3.5);
      // Deep bottom cel shadow
      ctx.fillStyle = 'rgba(5,46,22,0.38)';
      ctx.beginPath(); ctx.ellipse(0, -12, 42, 12, 0, 0, 6.2832); ctx.fill();
      // Inner lighter jelly core
      ELL(0, -40, 32, 24, '#22c55e', 0);
      // Rising bubbles inside body
      for (let i = 0; i < 6; i++) {
        const bx = -28 + i * 11, by = -12 - ((t * 18 + i * 17) % 44);
        ELL(bx, by, 2.5 + (i % 3), 2.5 + (i % 3), 'rgba(220,255,235,0.58)', 0);
      }
      // Glossy crescent specular highlight
      ELL(-20, -56, 13, 6.5, 'rgba(255,255,255,0.52)', 0, -0.58);
      ELL(-6, -66, 5, 3, 'rgba(255,255,255,0.45)', 0, -0.3);
      // Royal bouncing crown (secondary delay)
      ctx.save(); ctx.translate(d * 3, -72 + Math.sin(t * 5.2 - 0.6) * 3.5); ctx.rotate(d * 0.08 + Math.sin(t * 4) * 0.04);
      POLY([[-24, 4], [-28, -22], [-12, -8], [0, -30], [12, -8], [28, -22], [24, 4]], '#facc15', 2.8);
      ctx.fillStyle = '#fef08a'; ctx.fillRect(-20, -2, 40, 4);
      ELL(0, -6, 4.5, 4.5, '#ef4444', 1.5); ELL(-14, -4, 3, 3, '#38bdf8', 1.2); ELL(14, -4, 3, 3, '#38bdf8', 1.2);
      ctx.restore();
      // Expressive fierce eyes + smug grin
      EYE(d * 6 - 14, -38, 10, '#14532d', d, hot ? 1 : 0.45);
      EYE(d * 6 + 14, -38, 10, '#14532d', d, hot ? 1 : 0.45);
      ctx.strokeStyle = '#052e16'; ctx.lineWidth = 3.2;
      ctx.beginPath(); ctx.arc(d * 6, -24, 13, 0.25, 2.89); ctx.stroke();
      ctx.restore();
    } else if (e.type === 'boss_magma') {
      const br = Math.sin(t * 3.2) * 2.5, sw = Math.sin(t * 4.2) * 9, pu = 0.55 + 0.45 * Math.sin(t * 4);
      // Heavy cracked legs
      [-1, 1].forEach(s => {
        RRECT(cx + s * 22 - 13, y - 30, 26, 30, 6, '#44403c', 3);
        ctx.fillStyle = '#f97316'; ctx.fillRect(cx + s * 22 - 11, y - 9, 22, 5);
        ctx.fillStyle = '#78716c'; ctx.fillRect(cx + s * 22 - 8, y - 26, 6, 12);
      });
      // Armored volcanic torso
      POLY([[cx - 42, y - 22], [cx - 56, y - 66 - br], [cx - 32, y - 96 - br], [cx + 32, y - 96 - br], [cx + 56, y - 66 - br], [cx + 42, y - 22]], '#57534e', 3.4);
      POLY([[cx - 32, y - 94 - br], [cx + 32, y - 94 - br], [cx + 40, y - 62 - br], [cx - 40, y - 62 - br]], '#78716c', 0);
      // Pulsing lava core & cracks
      GLOW(cx, y - 58 - br, 54, '#f97316', 0.35 * pu + 0.12);
      ELL(cx, y - 58 - br, 16, 13, hot ? '#fef08a' : '#f97316', 2);
      ctx.strokeStyle = hot ? '#fef08a' : '#fb923c'; ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(cx - 8, y - 88 - br); ctx.lineTo(cx, y - 58 - br); ctx.lineTo(cx - 12, y - 30);
      ctx.moveTo(cx - 36, y - 68 - br); ctx.lineTo(cx - 14, y - 56 - br);
      ctx.moveTo(cx + 36, y - 64 - br); ctx.lineTo(cx + 14, y - 52 - br);
      ctx.stroke();
      // Articulated floating boulder fists
      [-1, 1].forEach(s => {
        ctx.save(); ctx.translate(cx + s * 58, y - 78 - br); ctx.rotate(s * (0.18 + (hot ? -0.45 : sw * 0.025)));
        RRECT(-16, 0, 32, 36, 10, '#57534e', 3);
        ELL(0, 50, 20, 17, '#44403c', 3.2);
        ctx.fillStyle = hot ? '#fef08a' : '#f97316';
        ctx.fillRect(-14, 42, 28, 7);
        ctx.restore();
      });
      // Volcanic horned head + furnace visor
      RRECT(cx - 26, y - 124 - br, 52, 34, 12, '#44403c', 3.2);
      ctx.fillStyle = '#78716c'; ctx.fillRect(cx - 18, y - 121 - br, 20, 7);
      POLY([[cx - 22, y - 118 - br], [cx - 36, y - 146 - br], [cx - 10, y - 122 - br]], '#292524', 2.6);
      POLY([[cx + 22, y - 118 - br], [cx + 36, y - 146 - br], [cx + 10, y - 122 - br]], '#292524', 2.6);
      GLOW(cx + d * 4, y - 107 - br, 22, '#fde047', 0.65);
      ctx.fillStyle = '#fef08a';
      POLY([[cx + d * 4 - 16, y - 113 - br], [cx + d * 4 - 4, y - 107 - br], [cx + d * 4 - 16, y - 103 - br]], '#fde047', 0);
      POLY([[cx + d * 4 + 16, y - 113 - br], [cx + d * 4 + 4, y - 107 - br], [cx + d * 4 + 16, y - 103 - br]], '#fde047', 0);
      RRECT(cx - 14, y - 99 - br, 28, 7, 3, hot ? '#fef08a' : '#7c2d12', 1.6);
    } else if (e.type === 'boss_frost') {
      const br = Math.sin(t * 3.8) * 2.5, sw = Math.sin(t * 4.5) * 9;
      // Heavy shaggy feet
      [-1, 1].forEach(s => { RRECT(cx + s * 22 - 12, y - 20, 24, 20, 6, '#dbeafe', 2.6); });
      // Scalloped shaggy fur torso
      ELL(cx, y - 42 - br, 46, 38, '#f0f9ff', 3.4);
      ELL(cx + 8, y - 34 - br, 34, 24, '#bae6fd', 0);
      for (let i = -3; i <= 3; i++) POLY([[cx + i * 13 - 7, y - 10], [cx + i * 13, y + 4], [cx + i * 13 + 7, y - 10]], '#e0f2fe', 1.8);
      // Heavy frosted arms
      [-1, 1].forEach(s => {
        ctx.save(); ctx.translate(cx + s * 44, y - 62 - br); ctx.rotate(s * (0.28 + sw * 0.03));
        RRECT(-14, 0, 28, 42, 12, '#f0f9ff', 3);
        ELL(0, 48, 17, 13, '#7dd3fc', 2.8);
        ctx.restore();
      });
      // Yeti head, ice crown & fierce roaring face
      ELL(cx, y - 78 - br, 32, 26, '#f8fafc', 3.4);
      // Blue frost face plate
      RRECT(cx - 22, y - 88 - br, 44, 24, 10, '#0284c7', 2.2);
      // Curved ice horns + jagged glacier crown
      POLY([[cx - 24, y - 92 - br], [cx - 50, y - 118 - br], [cx - 14, y - 98 - br]], '#38bdf8', 2.5);
      POLY([[cx + 24, y - 92 - br], [cx + 50, y - 118 - br], [cx + 14, y - 98 - br]], '#38bdf8', 2.5);
      [-12, 0, 12].forEach(o => POLY([[cx + o - 6, y - 99 - br], [cx + o, y - 118 - Math.abs(o) * 0.25 - br], [cx + o + 6, y - 99 - br]], '#bae6fd', 2));
      EYE(cx + d * 4 - 11, y - 78 - br, 7.5, '#dc2626', d, 1);
      EYE(cx + d * 4 + 11, y - 78 - br, 7.5, '#dc2626', d, 1);
      RRECT(cx - 14, y - 66 - br, 28, 10, 4, '#0c4a6e', 2);
      ctx.fillStyle = '#fff';
      for (let i = 0; i < 4; i++) ctx.fillRect(cx - 11 + i * 6.5, y - 65 - br, 3.5, 4);
      // Breath mist puff
      if (hot) ELL(cx + d * 24, y - 62 - br, 9 + Math.sin(t * 20) * 3, 6, 'rgba(224,242,254,0.6)', 0);
    } else if (e.type === 'boss_alien') {
      const bob = Math.sin(t * 3.1) * 3.5;
      // Glowing tractor beam cone
      POLY([[cx - 14, cy + 16 + bob], [cx - 32, cy + 54 + bob], [cx + 32, cy + 54 + bob], [cx + 14, cy + 16 + bob]], 'rgba(74,222,128,0.2)', 0);
      // Sleek saucer hull
      ELL(cx, cy + 20 + bob, 48, 13, '#475569', 3);
      ELL(cx, cy + 16 + bob, 44, 9, '#94a3b8', 0);
      for (let i = 0; i < 5; i++) {
        const lx = cx - 30 + i * 15, on = Math.sin(t * 9 + i * 1.4) > 0;
        ELL(lx, cy + 22 + bob, 3.6, 3.6, on ? '#fde047' : '#4ade80', 1);
      }
      // Alien commander torso + glass rim
      ELL(cx, cy - 6 + bob, 27, 30, '#22c55e', 3.2);
      ELL(cx - 6, cy - 16 + bob, 13, 12, '#86efac', 0);
      // Glossy tilted eyes + golden monocle
      [-1, 1].forEach(s => {
        ctx.save(); ctx.translate(cx + s * 11, cy - 7 + bob); ctx.rotate(s * 0.35);
        ELL(0, 0, 10.5, 6.8, '#020617', 2);
        ELL(s * 2.5, -2, 3.2, 2, '#fff', 0);
        ctx.restore();
        const ax = cx + s * 20 + Math.sin(t * 4.5 + s) * 4, ay = cy - 60 + bob;
        ctx.strokeStyle = '#15803d'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(cx + s * 9, cy - 32 + bob); ctx.quadraticCurveTo(cx + s * 22, cy - 50 + bob, ax, ay); ctx.stroke();
        GLOW(ax, ay, 12, '#bef264', 0.85);
        ELL(ax, ay, 4.5, 4.5, '#fde047', 1.5);
      });
      ctx.strokeStyle = '#facc15'; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.arc(cx + 11, cy - 7 + bob, 12.5, 0, 6.2832); ctx.stroke();
      // Smug grin
      ctx.strokeStyle = '#052e16'; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.arc(cx + d * 2, cy + 7 + bob, 8.5, 0.15, 2.75); ctx.stroke();
      // Orbiting chess pieces
      for (let i = 0; i < 3; i++) {
        const a = t * 1.9 + i * 2.094, ox = cx + Math.cos(a) * 54, oy = cy + Math.sin(a) * 18 - 6 + bob;
        const wht = i % 2 === 0;
        RRECT(ox - 7, oy - 7, 14, 14, 3, wht ? '#f8fafc' : '#0f172a', 2);
        ctx.fillStyle = wht ? '#0f172a' : '#fde047';
        ctx.fillRect(ox - 3, oy - 3, 6, 6);
      }
    } else if (e.type === 'boss_dragon') {
      const fl = Math.sin(t * 6.8) * 26, ts = Math.sin(t * 3.6) * 13;
      ctx.save(); ctx.translate(cx, cy); ctx.scale(d, 1);
      // Far wing (darker, phase lag)
      const fl2 = Math.sin(t * 6.8 - 0.6) * 24;
      POLY([[0, -8], [-20, -76 - fl2], [-60, -56 - fl2 * 0.7], [-40, -18]], '#7f1d1d', 2.4);
      // Articulated sweeping tail + golden spear tip
      ctx.strokeStyle = '#0c081a'; ctx.lineWidth = 19; ctx.beginPath(); ctx.moveTo(-28, 6); ctx.quadraticCurveTo(-72, 26 + ts, -100, ts); ctx.stroke();
      ctx.strokeStyle = '#b91c1c'; ctx.lineWidth = 13; ctx.stroke();
      POLY([[-94, ts - 13], [-122, ts], [-94, ts + 13]], '#facc15', 2.4);
      // Armored wyvern torso + golden belly plates
      ELL(0, 2, 54, 34, '#dc2626', 3.4);
      ELL(4, -10, 36, 16, '#ef4444', 0);
      ELL(8, 20, 38, 11, '#facc15', 1.8);
      for (let i = -2; i <= 2; i++) { ctx.strokeStyle = '#b45309'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(8 + i * 11, 11); ctx.lineTo(8 + i * 11, 29); ctx.stroke(); }
      // Back & front clawed legs
      [-22, 18].forEach(o => {
        RRECT(o, 22, 13, 18, 4, '#991b1b', 2.2);
        POLY([[o - 2, 40], [o + 6, 48], [o + 14, 40]], '#fde68a', 1.8);
      });
      // Near articulated bat wing with glowing membrane
      POLY([[2, -6], [26, -84 + fl], [74, -68 + fl * 0.8], [94, -32 + fl * 0.4], [60, -24], [42, -4]], '#b91c1c', 3);
      POLY([[8, -8], [28, -74 + fl], [64, -60 + fl * 0.78], [46, -18]], '#ef4444', 0);
      ctx.strokeStyle = '#7f1d1d'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(4, -8); ctx.lineTo(74, -68 + fl * 0.8); ctx.moveTo(4, -8); ctx.lineTo(94, -32 + fl * 0.4); ctx.moveTo(4, -8); ctx.lineTo(48, -78 + fl * 0.9); ctx.stroke();
      // Neck + Fierce Dragon Head + Horns
      ELL(44, -8, 19, 17, '#dc2626', 3);
      ELL(66, -18, 25, 20, '#ef4444', 3.2);
      // Jaw opens on telegraph
      const jaw = hot ? 8 : 0;
      POLY([[78, -26], [112, -19], [108, -7], [78, -8]], '#dc2626', 2.6);
      POLY([[76, -6 + jaw], [108, -4 + jaw], [100, 4 + jaw], [76, 4 + jaw]], '#991b1b', 2.4);
      if (hot) GLOW(106, -6, 36, '#f97316', 0.9);
      ctx.fillStyle = '#fff';
      POLY([[90, -8], [94, -1], [98, -8]], '#fff', 0);
      POLY([[101, -8], [104, -2], [107, -8]], '#fff', 0);
      // Swept golden horns
      POLY([[52, -32], [28, -64], [62, -36]], '#fde047', 2.4);
      POLY([[62, -36], [48, -70], [74, -38]], '#facc15', 2.4);
      // Fierce amber slit eye
      EYE(68, -22, 7.5, '#f59e0b', 1, 1);
      ctx.restore();
    } else if (e.type === 'boss_bog') {
      const br = Math.sin(t * 4.2) * 3.5, lick = e.pend === 'lob' && e.tele > 0;
      // Muscular frog body + pulsing throat sac
      ELL(cx, y - 28, 46, 30 + br * 0.6, '#4d7c0f', 3.4);
      ELL(cx, y - 16, 30, 15 + br, '#d9f99d', 2.4);
      // Mossy warts
      [[-28, -34], [16, -50], [30, -24], [-8, -22]].forEach(([a, b]) => ELL(cx + a, y + b, 6.5, 5, '#84cc16', 1.8));
      // Stalked golden eyes
      [-1, 1].forEach(s => {
        ELL(cx + s * 19, y - 62, 13, 13, '#65a30d', 2.8);
        EYE(cx + s * 19 + d * 2, y - 62, 9, '#eab308', d, hot ? 0.8 : 0.2);
      });
      // Wide mouth + whip tongue
      ctx.fillStyle = '#1a2e05'; ctx.beginPath(); ctx.arc(cx, y - 30, 23, 0, 3.1416); ctx.fill(); OL(2.8);
      if (lick) {
        ctx.strokeStyle = '#f472b6'; ctx.lineWidth = 9;
        ctx.beginPath(); ctx.moveTo(cx, y - 28); ctx.quadraticCurveTo(cx + d * 24, y - 48, cx + d * 50, y - 38); ctx.stroke();
        ELL(cx + d * 50, y - 38, 6, 5, '#fb7185', 1.5);
      }
      // Swaying swamp cattails + spore cap on back
      ctx.strokeStyle = '#4d7c0f'; ctx.lineWidth = 3.5;
      [-16, 0, 16].forEach(o => {
        const sw = Math.sin(t * 3 + o) * 5;
        ctx.beginPath(); ctx.moveTo(cx + o, y - 68); ctx.quadraticCurveTo(cx + o + sw, y - 84, cx + o + sw * 0.8, y - 96); ctx.stroke();
        ELL(cx + o + sw * 0.8, y - 98, 4.5, 7.5, '#78350f', 1.8);
      });
      for (let i = 0; i < 4; i++) ELL(cx - 32 + i * 21, y - 14 - ((t * 20 + i * 23) % 42), 3.5, 3.5, 'rgba(190,242,100,0.65)', 0);
    } else if (e.type === 'boss_pharaoh') {
      ctx.save(); ctx.translate(cx, cy); ctx.scale(1.32, 1.32); ctx.translate(-cx, -cy);
      const fl = Math.sin(t * 3.4) * 6;
      // Swirling golden sand vortex rings below
      ctx.strokeStyle = 'rgba(253,224,71,0.45)'; ctx.lineWidth = 3;
      for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.ellipse(cx, cy + 39 + i * 5, 24 + i * 7, 5.5, 0, 0, 6.2832); ctx.stroke(); }
      // Royal lapis robe
      POLY([[cx - 34, cy - 14], [cx - 24, cy + 40], [cx + 24, cy + 40], [cx + 34, cy - 14]], '#1e3a8a', 2.8);
      POLY([[cx - 10, cy - 10], [cx + 10, cy - 10], [cx + 8, cy + 38], [cx - 8, cy + 38]], '#facc15', 1.6);
      // Floating gilded gauntlets
      [-1, 1].forEach(s => {
        ELL(cx + s * 45, cy + 12 + s * fl, 9, 13, '#fde68a', 2.4);
        ELL(cx + s * 45, cy + 28 + s * fl, 5.5, 7, '#f59e0b', 2);
      });
      // Striped Nemes headdress
      POLY([[cx - 38, cy - 35], [cx + 38, cy - 35], [cx + 44, cy + 6], [cx + 24, cy + 6], [cx + 24, cy - 14], [cx - 24, cy - 14], [cx - 24, cy + 6], [cx - 44, cy + 6]], '#facc15', 3);
      ctx.fillStyle = '#1e40af'; for (let i = -30; i < 32; i += 12) ctx.fillRect(cx + i, cy - 35, 5, 21);
      // Masked golden face + blazing eyes
      ELL(cx, cy - 12, 21, 25, '#fef3c7', 2.8);
      RRECT(cx + d * 2 - 15, cy - 20, 30, 8, 3, '#020617', 1);
      GLOW(cx + d * 2, cy - 16, 20, hot ? '#ef4444' : '#22d3ee', 0.85);
      ctx.fillStyle = hot ? '#fca5a5' : '#67e8f9';
      ctx.fillRect(cx + d * 2 - 12, cy - 18, 9, 4); ctx.fillRect(cx + d * 2 + 3, cy - 18, 9, 4);
      // Uraeus cobra crest & false beard
      POLY([[cx - 4, cy - 35], [cx, cy - 54], [cx + 4, cy - 35]], '#16a34a', 2.2);
      RRECT(cx - 3.5, cy + 6, 7, 19, 3, '#1e40af', 1.6);
      ctx.restore();
    } else if (e.type === 'boss_kraken') {
      ctx.lineCap = 'round';
      // 6 articulated multi-joint curling tentacles with glowing suction cups
      for (let i = 0; i < 6; i++) {
        const bx = cx - 40 + i * 16, sw = Math.sin(t * 3.1 + i * 0.9) * 18, ex = bx + sw * 1.25;
        ctx.beginPath(); ctx.moveTo(bx, cy + 16); ctx.quadraticCurveTo(bx + sw, cy + 48, ex, cy + 78);
        ctx.strokeStyle = 'rgba(10,6,24,0.9)'; ctx.lineWidth = 16; ctx.stroke();
        ctx.strokeStyle = i % 2 ? '#0e7490' : '#0891b2'; ctx.lineWidth = 11; ctx.stroke();
        ctx.strokeStyle = '#67e8f9'; ctx.lineWidth = 3.5; ctx.stroke();
        for (let k = 1; k < 4; k++) {
          const sx = bx + sw * 0.5 * k / 3 + (ex - bx) * k / 8, sy = cy + 18 + k * 17;
          ELL(sx, sy, 2.8, 2.8, '#cffafe', 0);
        }
      }
      // Side mantle fins
      const fin = Math.sin(t * 3.8) * 6;
      POLY([[cx - 44, cy - 10], [cx - 72, cy - 28 + fin], [cx - 50, cy + 12]], '#0e7490', 2.8);
      POLY([[cx + 44, cy - 10], [cx + 72, cy - 28 - fin], [cx + 50, cy + 12]], '#0e7490', 2.8);
      // Huge bulbous bio-luminescent mantle
      ELL(cx, cy - 6, 56, 44, '#0891b2', 3.6);
      ELL(cx - 8, cy - 24, 34, 15, '#22d3ee', 0);
      ELL(cx - 14, cy - 28, 16, 7, 'rgba(255,255,255,0.42)', 0, -0.28);
      // Giant hypnotic central eye
      EYE(cx + d * 6, cy - 2, 18, hot ? '#ef4444' : '#7c3aed', d);
      ctx.fillStyle = '#09090b'; ctx.fillRect(cx + d * 6 + d * 7 - 2, cy - 13, 4, 22);
      // Rising bubbles
      for (let i = 0; i < 4; i++) ELL(cx - 38 + i * 24, cy - 52 - ((t * 16 + i * 13) % 24), 3, 3, 'rgba(165,243,252,0.65)', 0);
    } else {
      // boss_void: Cosmic Void Titan
      const pu = Math.sin(t * 3.6) * 5;
      GLOW(cx, cy, 86 + pu, '#d946ef', 0.52);
      // Radiating energy spikes
      for (let i = 0; i < 8; i++) {
        const a = t * 0.9 + i * 0.7854;
        ctx.strokeStyle = i % 2 ? '#e879f9' : '#a855f7'; ctx.lineWidth = 3.5;
        ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * 44, cy + Math.sin(a) * 44);
        ctx.lineTo(cx + Math.cos(a) * (68 + pu), cy + Math.sin(a) * (68 + pu)); ctx.stroke();
      }
      // Singularity core
      ELL(cx, cy, 44, 44, '#090418', 3.6);
      ELL(cx, cy, 38, 38, '#2e1065', 0);
      // Counter-rotating accretion rings
      for (let i = 0; i < 4; i++) {
        const a = t * (1.25 + i * 0.35) + i;
        ctx.strokeStyle = ['#f0abfc', '#c026d3', '#e879f9', '#a21caf'][i];
        ctx.lineWidth = 4;
        ctx.beginPath(); ctx.ellipse(cx, cy, 58 + i * 5, 14 + i * 6, a * 0.3, a, a + 1.8); ctx.stroke();
      }
      // Terrifying dilating central eye
      ELL(cx + d * 4, cy, 26, 15 + Math.sin(t * 2.4) * 2.5, hot ? '#fecaca' : '#fdf4ff', 2.8);
      ELL(cx + d * 9, cy, hot ? 10 : 8, 13, hot ? '#dc2626' : '#a21caf', 0);
      ctx.fillStyle = '#09090b'; ctx.fillRect(cx + d * 9 - 2, cy - 12, 4, 24);
    }
    if (e.hp < e.maxHp * 0.5) {
      ctx.strokeStyle = 'rgba(0,0,0,0.48)'; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.moveTo(cx - 10, cy - 20); ctx.lineTo(cx - 4, cy - 8); ctx.lineTo(cx - 14, cy + 4); ctx.stroke();
    }
  }

  const NOW = e => frameTime + (e.x || 0) * 0.013;
  const ART = {
    slime(e, cx, top, th) {
      const tm = NOW(e), j = 1 + Math.sin(tm * 6) * 0.08, h = e.h, d = e.dir;
      SHADOW(cx, top + h, 17, 3.5);
      ctx.save(); ctx.translate(cx, top + h); ctx.scale(j, 1 / j);
      ctx.fillStyle = th.slimeCol;
      ctx.beginPath(); ctx.moveTo(-18, 0); ctx.bezierCurveTo(-22, -h * 1.55, 22, -h * 1.55, 18, 0); ctx.closePath(); ctx.fill(); OL(2.2);
      ELL(-6, -h * 0.82, 5.5, 2.8, 'rgba(255,255,255,0.45)', 0, -0.45);
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(-5 + d * 2.5, -h * 0.48, 3.1, 0, 6.2832);
      ctx.arc(6 + d * 2.5, -h * 0.48, 3.1, 0, 6.2832);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(-6 + d * 2.5, -h * 0.52, 1.1, 0, 6.2832);
      ctx.arc(5 + d * 2.5, -h * 0.52, 1.1, 0, 6.2832);
      ctx.fill();
      ctx.restore();
    },
    hopper(e, cx, top, th) {
      const air = !e.onGround, by = top + e.h, d = e.dir;
      SHADOW(cx, by, air ? 11 : 15, 3.5);
      ctx.fillStyle = th.hopperLeg;
      ctx.fillRect(cx - 14, by - (air ? 6 : 9), 5, air ? 6 : 9);
      ctx.fillRect(cx + 9, by - (air ? 6 : 9), 5, air ? 6 : 9);
      ELL(cx, by - 14 - (air ? 3 : 0), 16, 12.5, th.hopperCol, 2.2);
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(cx + d * 2 - 5, by - 16 - (air ? 3 : 0), 2.8, 0, 6.2832);
      ctx.arc(cx + d * 2 + 5, by - 16 - (air ? 3 : 0), 2.8, 0, 6.2832);
      ctx.fill();
    },
    drone(e, cx, top, th) {
      const tm = NOW(e), cy = top + e.h / 2, d = e.dir;
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(d * 0.08);
      const rw = 10 + Math.sin(tm * 32) * 3;
      ctx.fillStyle = 'rgba(226,232,240,0.75)';
      ctx.fillRect(-17 - rw, -14, rw * 2, 3);
      ctx.fillRect(17 - rw, -14, rw * 2, 3);
      ctx.fillStyle = '#334155'; ctx.fillRect(-18, -12, 2, 7); ctx.fillRect(16, -12, 2, 7);
      ELL(0, 1, 17, 12, th.droneCol, 2.4);
      RRECT(d * 4 - 8, -4, 16, 7, 3.5, '#0f172a', 0);
      ctx.fillStyle = '#fca5a5'; ctx.fillRect(d * 6 - 3, -1.5, 6, 3);
      ctx.restore();
    },
    wisp(e, cx, top, th) {
      const tm = NOW(e), cy = top + e.h / 2, d = e.dir;
      GLOW(cx, cy, 28, '#a78bfa', 0.45);
      for (let i = 2; i >= 1; i--) {
        ELL(cx - d * i * 7, cy + Math.sin(tm * 6 + i) * 3 + i * 2, 10 - i * 2.5, 9 - i * 2, 'rgba(196,181,253,' + (0.42 - i * 0.1) + ')', 0);
      }
      ELL(cx, cy, 12.5, 12.5, '#c4b5fd', 2);
      ctx.fillStyle = '#3b0764';
      ctx.beginPath();
      ctx.arc(cx - 4 + d * 2, cy - 1, 2.6, 0, 6.2832);
      ctx.arc(cx + 4 + d * 2, cy - 1, 2.6, 0, 6.2832);
      ctx.fill();
    },
    turret(e, cx, top, th) {
      const by = top + e.h, d = e.dir, rc = (e.attackCooldown || 0) < 0.3;
      SHADOW(cx, by, 18, 3.5);
      RRECT(cx - 17, by - 14, 34, 14, 4, '#475569', 2.2);
      ELL(cx, by - 22, 13.5, 13.5, th.turretCol, 2.4);
      ctx.save(); ctx.translate(cx, by - 22); ctx.scale(d, 1);
      RRECT(4, -4.5, 20 - (rc ? 4 : 0), 9, 2.5, '#334155', 2);
      if (rc) GLOW(26, 0, 12, '#fbbf24', 0.8);
      ctx.restore();
      ctx.fillStyle = '#fef08a'; ctx.beginPath(); ctx.arc(cx - d * 2, by - 23, 3, 0, 6.2832); ctx.fill();
    },
    charger(e, cx, top, th) {
      const tm = NOW(e), by = top + e.h, d = e.dir, ch = e.state === 'charge', wu = e.state === 'windup';
      const run = Math.sin(tm * (ch ? 24 : 9)) * 5;
      SHADOW(cx, by, 22, 4);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(cx - 13, by - 9 + Math.max(0, run) * 0.3, 5, 9);
      ctx.fillRect(cx + 8, by - 9 + Math.max(0, -run) * 0.3, 5, 9);
      ELL(cx, by - 17, 21, 14, th.chargerCol, 2.4);
      POLY([[cx + d * 13, by - 25], [cx + d * 24, by - 36], [cx + d * 20, by - 20]], '#f8fafc', 1.8);
      ctx.fillStyle = wu || ch ? '#ef4444' : '#fde047';
      ctx.beginPath(); ctx.arc(cx + d * 12, by - 19, 3.2, 0, 6.2832); ctx.fill();
      if (ch) GLOW(cx + d * 12, by - 19, 14, '#ef4444', 0.65);
    },
    golem(e, cx, top, th) {
      const tm = NOW(e), by = top + e.h, d = e.dir, sw = Math.sin(tm * 3) * 3.5;
      SHADOW(cx, by, 24, 4.5);
      [-1, 1].forEach(s => RRECT(cx + s * 27 - 7, by - 32 + s * sw, 14, 22, 4, LT(th.golemCol, 0.2), 2.2));
      RRECT(cx - 22, by - 44, 44, 42, 8, th.golemCol, 2.6);
      ctx.fillStyle = th.golemEye;
      ctx.fillRect(cx + d * 4 - 9, by - 32, 6, 4.5);
      ctx.fillRect(cx + d * 4 + 3, by - 32, 6, 4.5);
    },
    brute(e, cx, top) {
      const tm = e.timer, by = top + e.h, d = e.dir, moving = Math.abs(e.vx || 0) > 4;
      const st = moving ? Math.sin(tm * 7) * 4.5 : 0, bob = moving ? Math.abs(Math.sin(tm * 7)) * -2 : Math.sin(tm * 3) * 1.2;
      const hot = e.tele > 0;
      ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(cx, by, 26, 4.5, 0, 0, 6.283); ctx.fill();
      // Legs grounded flush on by
      ctx.fillStyle = '#1c1917'; ctx.fillRect(cx - 19 + st, by - 17, 15, 17); ctx.fillRect(cx + 4 - st, by - 17, 15, 17);
      ctx.fillStyle = '#44403c'; ctx.fillRect(cx - 17 + st, by - 15, 11, 13); ctx.fillRect(cx + 6 - st, by - 15, 11, 13);
      // Torso
      ctx.fillStyle = '#1c1917'; ctx.fillRect(cx - 26, by - 50 + bob, 52, 36);
      ctx.fillStyle = '#78716c'; ctx.fillRect(cx - 24, by - 48 + bob, 48, 32);
      ctx.fillStyle = '#a8a29e'; ctx.fillRect(cx - 22, by - 46 + bob, 44, 9);
      // Iron shoulder plates & studded belt
      ctx.fillStyle = '#57534e'; ctx.fillRect(cx - 28, by - 50 + bob, 10, 14); ctx.fillRect(cx + 18, by - 50 + bob, 10, 14);
      ctx.fillStyle = '#292524'; ctx.fillRect(cx - 24, by - 24 + bob, 48, 5);
      ctx.fillStyle = '#d6d3d1'; ctx.fillRect(cx - 12, by - 23 + bob, 4, 3); ctx.fillRect(cx + 8, by - 23 + bob, 4, 3);
      // Head & horns
      ctx.fillStyle = '#1c1917'; ctx.fillRect(cx + d * 2 - 15, by - 64 + bob, 30, 20);
      ctx.fillStyle = '#a8a29e'; ctx.fillRect(cx + d * 2 - 13, by - 62 + bob, 26, 16);
      ctx.fillStyle = '#f5f5f4';
      ctx.beginPath(); ctx.moveTo(cx - 10, by - 60 + bob); ctx.lineTo(cx - 18, by - 73 + bob); ctx.lineTo(cx - 4, by - 62 + bob); ctx.fill();
      ctx.beginPath(); ctx.moveTo(cx + 10, by - 60 + bob); ctx.lineTo(cx + 18, by - 73 + bob); ctx.lineTo(cx + 4, by - 62 + bob); ctx.fill();
      // Eyes
      ctx.fillStyle = hot ? '#fde047' : '#ef4444';
      ctx.fillRect(cx + d * 4 - 7, by - 56 + bob, 5, 4); ctx.fillRect(cx + d * 4 + 2, by - 56 + bob, 5, 4);
    },
    spitter(e, cx, top) {
      const tm = e.timer, by = top + e.h, d = e.dir, hot = e.tele > 0, sw = Math.sin(tm * 3.4) * 3;
      ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.beginPath(); ctx.ellipse(cx, by, 16, 3.5, 0, 0, 6.283); ctx.fill();
      // Grounded pot/base + stem
      ctx.fillStyle = '#14532d'; ctx.fillRect(cx - 12, by - 8, 24, 8);
      ctx.fillStyle = '#22c55e'; ctx.fillRect(cx - 16, by - 11, 10, 4); ctx.fillRect(cx + 6, by - 11, 10, 4);
      ctx.fillStyle = '#15803d'; ctx.fillRect(cx - 4 + sw * 0.4, by - 28, 8, 22);
      // Bulb head (puffs on telegraph)
      const puff = hot ? 3 : 0;
      ctx.fillStyle = '#0f172a'; ctx.fillRect(cx - 16 - puff + sw, by - 46 - puff, 32 + puff * 2, 24 + puff);
      ctx.fillStyle = '#ec4899'; ctx.fillRect(cx - 14 - puff + sw, by - 44 - puff, 28 + puff * 2, 20 + puff);
      ctx.fillStyle = '#f472b6'; ctx.fillRect(cx - 12 + sw, by - 42 - puff, 24, 6);
      ctx.fillStyle = '#fbcfe8'; ctx.fillRect(cx - 10 + sw, by - 32, 4, 4); ctx.fillRect(cx - 2 + sw, by - 29, 3, 3);
      // Mouth opening
      ctx.fillStyle = '#4a044e'; ctx.fillRect(cx + (d > 0 ? 4 : -16) + sw, by - 38, 12, hot ? 10 : 6);
      if (hot) { ctx.fillStyle = '#a3e635'; ctx.fillRect(cx + (d > 0 ? 6 : -14) + sw, by - 36, 8, 6); }
    },
    warden(e, cx, top) {
      const tm = e.timer, cy = top + e.h / 2 + Math.sin(tm * 3.6) * 3, d = e.dir, hot = e.tele > 0;
      ctx.strokeStyle = hot ? '#f43f5e' : '#c084fc'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(cx, cy, 22, 8, tm * (hot ? 3.2 : 1.4), 0, 6.283); ctx.stroke();
      ctx.fillStyle = '#0f172a';
      ctx.beginPath(); ctx.moveTo(cx, cy - 20); ctx.lineTo(cx + 16, cy); ctx.lineTo(cx, cy + 20); ctx.lineTo(cx - 16, cy); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#581c87';
      ctx.beginPath(); ctx.moveTo(cx, cy - 17); ctx.lineTo(cx + 13, cy); ctx.lineTo(cx, cy + 17); ctx.lineTo(cx - 13, cy); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#a855f7';
      ctx.beginPath(); ctx.moveTo(cx, cy - 15); ctx.lineTo(cx + 11, cy); ctx.lineTo(cx, cy); ctx.closePath(); ctx.fill();
      ctx.fillStyle = hot ? '#fef08a' : '#f0abfc';
      ctx.fillRect(cx + d * 2 - 4, cy - 4, 8, 8);
      ctx.fillStyle = '#0f172a'; ctx.fillRect(cx + d * 2 - 1, cy - 2, 3, 4);
      // Orbiting crystal specks
      ctx.fillStyle = '#d8b4fe';
      ctx.fillRect(cx + Math.cos(tm * 3) * 19 - 2, cy + Math.sin(tm * 3) * 9 - 2, 4, 4);
      ctx.fillRect(cx - Math.cos(tm * 3) * 19 - 2, cy - Math.sin(tm * 3) * 9 - 2, 4, 4);
    },
    bomber(e, cx, top) {
      const tm = e.timer, cy = top + e.h / 2 + Math.sin(tm * 4.2) * 2.5, fl = Math.sin(tm * 16) * 7, hot = e.tele > 0;
      // Flapping bat-like retro wings
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(cx - 28, cy - 10 + fl * 0.6, 16, 10); ctx.fillRect(cx + 12, cy - 10 - fl * 0.6, 16, 10);
      ctx.fillStyle = '#334155';
      ctx.fillRect(cx - 26, cy - 8 + fl * 0.6, 12, 6); ctx.fillRect(cx + 14, cy - 8 - fl * 0.6, 12, 6);
      // Body
      ctx.fillStyle = '#0f172a'; ctx.fillRect(cx - 15, cy - 12, 30, 22);
      ctx.fillStyle = '#475569'; ctx.fillRect(cx - 13, cy - 10, 26, 18);
      ctx.fillStyle = '#94a3b8'; ctx.fillRect(cx - 11, cy - 8, 22, 5);
      // Glowing goggles & wing tips
      ctx.fillStyle = hot ? '#ef4444' : '#fb923c';
      ctx.fillRect(cx + e.dir * 3 - 5, cy - 2, 4, 4); ctx.fillRect(cx + e.dir * 3 + 2, cy - 2, 4, 4);
      ctx.fillStyle = '#1e293b'; ctx.fillRect(cx - 26, cy - 2 + fl * 0.6, 4, 4); ctx.fillRect(cx + 22, cy - 2 - fl * 0.6, 4, 4);
      // Hanging bomb
      ctx.fillStyle = hot ? '#ef4444' : '#0f172a';
      ctx.beginPath(); ctx.arc(cx, cy + 16, hot ? 8 : 6.5, 0, 6.283); ctx.fill();
      ctx.fillStyle = hot ? '#fde047' : '#94a3b8'; ctx.fillRect(cx - 2, cy + 12, 3, 3);
    }
  };
  function drawEntityArt(e, cx, top, th) {
    const sp = SE.enemyRegistry[e.type];
    if (sp.miniOf) { const s = 0.62, anchor = e.isFlyer ? top : top + e.h; ctx.save(); ctx.translate(cx, anchor); ctx.scale(s, s); ctx.translate(-cx, -anchor); drawEnemy({ ...e, type: sp.miniOf, isBoss: false, miniRender: true, x: cx - (e.w / s) / 2, w: e.w / s, h: e.h / s, bossPhase: 1 }); ctx.restore(); }
    else if (sp.tough && ART[e.type]) { const an = e.isFlyer ? top + e.h / 2 : top + e.h; ctx.save(); ctx.translate(cx, an); ctx.translate(-cx, -an); ART[e.type](e, cx, top, th); ctx.restore(); } else return false;
    if (sp.tough || sp.miniOf) { const w = e.w + 8, y0 = top - (sp.miniOf ? 34 : 14); ctx.fillStyle = 'rgba(0,0,0,0.65)'; ctx.fillRect(cx - w / 2 - 1, y0 - 1, w + 2, 7); ctx.fillStyle = sp.miniOf ? '#f43f5e' : '#fb923c'; ctx.fillRect(cx - w / 2, y0, w * Math.max(0, e.hp / e.maxHp), 5); }
    return true;
  }

  // ---- tile-map engine: ASCII chunks stitched into a grid, merged into solid runs ----
  // # ground  = bridge  ~ crumble  ^ spikes  c coin  h heart  s spring  S saw  f flame  d dropper
  // m moving platform  K checkpoint  e ground enemy  a flyer  t turret  P spawn  G goal
  const ck = (d, dy, ...r) => ({ d, dy, r: r.map(s => s.padEnd(16, '.').slice(0, 16)) });
  const CH = [
    ck(0, 0, '', '..c.c.c.....c.c.', '.......e........', '################'),
    ck(0, -1, '', '.c.c......c.c...', '.....e....e.....', '################'),
    ck(0, 1, '', '..c.c.c.c.......', '.........e......', '################'),
    ck(1, 0, '', '.......c........', '......c.c.......', '#####...########'),
    ck(1, 0, '', '................', '......c..c......', '####....########'),
    ck(1, 0, '', '..c.c.c..c.c.c..', '................', '###.~~~.~~~.####'),
    ck(1, 0, '', '....c..c........', '.......^^..e....', '################'),
    ck(1, 0, '', '...ccc.....ccc..', '..====.....====.', '................', '......e.........', '################'),
    ck(1, 0, '', '.........cc.....', '.........####...', '......########..', '################'),
    ck(2, 0, '.........h......', '.......====.....', '', '', '..s.........e...', '################'),
    ck(2, 0, '', '..c..c.c........', '', '..........t..e..', '################'),
    ck(2, 0, '', '..c.c.....c.c...', '', '.......S........', '################'),
    ck(2, 0, '', '...c..c..c..c...', '', '....f.......f...', '################'),
    ck(2, 0, '.......d........', '', '..c.........c...', '......e.........', '################'),
    ck(2, 0, '', '..c.c.....c.c...', '', '.........m......', '#####........###'),
    ck(2, 0, '', '..c.c.....c.c...', '..===.....===...', '', '....###..###....', '', '###..........###'),
    ck(3, 0, '', '..c.c.c.c.c.....', '', '..^^.....S...e..', '################'),
    ck(3, 0, '.......a........', '..c...c.....c...', '.....====.......', '', '..e.........e...', '################'),
    ck(3, 0, '', '..c.c.c.c.c.c...', '', '..t.........t...', '################'),
    ck(3, 0, '.....h..........', '..c.ccc..ccc.c..', '..===.....===...', '', '..a.....e.....a.', '################')
  ];
  const REST = ck(0, 0, '', '..c.c.c.c.c.....', '...K.......T....', '################');
  CH.push(
    ck(1, 0, '################', '', '', '', '..c.c.c.c.c.c...', '..T....e....T...', '################'),
    ck(2, 0, '.....h..........', '.......####.....', '.......c..c.....', '', '', '.s.........e....', '################'),
    ck(2, -2, '', '..c.....c.......', '.=====...=====..', '', '...e............', '################'),
    ck(1, 2, '', '..c.c.c.c.c.c...', '', '.....e...e......', '################'),
    ck(3, 0, '', '...c...c...c....', '', '......S.........', '###.~~.~~.~~####'),
    ck(3, 0, '', '.......t........', '.....#####......', '', '..c.c.....c.c...', '..e......e......', '################'),
    ck(2, 0, '', '.c...c...c...c.', '', '.###...###...###', '', '', '#............###'),
    ck(3, 0, '.....h.....h....', '..c.c.====.c.c..', '', '.a.........a...', '..e.........e...', '################'),
    ck(3, 0, '', '.....h..........', '..c.c...c.c.....', '..===....===....', '#..............#', '#....e.....e...#', '################'),
    ck(0, 0, '', '..c.c.c.c.c.c...', 'T.....e.......T.', '################')
  );
  const START = ck(0, 0, '', '................', '..P.............', '################');
  const END = ck(0, 0, '', '................', '', '..........G.....', '################');
  const ARENA = { d: 0, dy: 0, r: ['..h..............h..', '..c.c............c.c.', '...=====........=====', '', '.K.................G..', '######################'].map(r => r.padEnd(22, '.')) };
  const PROPS = { meadow: ['tree', 'bush', 'flower', 'grass', 'mushroom'], cavern: ['crystal', 'stalagmite', 'lantern', 'shroom_glow'], glacier: ['pine', 'ice_spire', 'snowdrift', 'frost_bush'], mars: ['mars_rock', 'alien_fern', 'antenna', 'mars_arch'], citadel: ['pillar', 'brazier', 'banner', 'obelisk'], volcano: ['char_tree', 'lava_rock', 'ember_vent', 'obsidian_spire'], swamp: ['bush', 'mushroom', 'shroom_glow', 'grass'], desert: ['mars_rock', 'stalagmite', 'grass', 'crystal'], abyss: ['frost_bush', 'crystal', 'shroom_glow', 'ice_spire'], void: ['obelisk', 'crystal', 'pillar', 'banner'] };

  function buildTileStages(cfg) {
    const stages = [], wIdx = SE.worlds.length; SE.worlds.push(cfg);
    const hpB = Math.round(wIdx * 0.4), spM = 1 + wIdx * 0.07, eliteP = wIdx >= 1 ? Math.min(0.55, 0.12 + wIdx * 0.05) : 0;
    for (let sub = 0; sub < 5; sub++) {
      const id = wIdx * 5 + sub, boss = sub === 4, rng = seededRand(777 + id * 131), dif = id / 49;
      const b = new SE.LevelBuilder(id, cfg.names[sub], cfg.biome, { isBossLevel: boss, bossName: boss ? SE.enemyRegistry[cfg.bossType].title : '' });
      const g = Array.from({ length: 24 }, () => []), gnd = [];
      let col = 0, gl = 16, last = -1, arenaCol = 0;
      const put = (ch, dy) => { gl = Math.max(13, Math.min(17, gl + (dy ?? ch.dy))); const n = ch.r.length; ch.r.forEach((row, i) => { const r = gl - (n - 1) + i; for (let c = 0; c < row.length; c++) { const k = row[c]; if (k === '.') continue; if (i === n - 1 && k === '#') gnd[col + c] = gl; else g[r][col + c] = k; } }); col += ch.r[0].length; };
      put(START);
      const total = boss ? 4 : 9 + Math.floor(id * 0.16), maxD = 1 + Math.floor(dif * 3.2);
      for (let i = 0; i < total; i++) {
        if (!boss && (i === Math.floor(total / 2) || i === Math.floor(total * 0.78))) { put(REST); continue; }
        const pool = CH.map((c, j) => [c, j]).filter(([c, j]) => c.d <= maxD && j !== last && (boss ? c.d <= 2 : true) && (j * 5 + wIdx * 3) % 7 !== 0);
        const [c, j] = pool[Math.floor(rng() * pool.length)]; last = j; put(c);
      }
      if (boss) { put(REST); arenaCol = col; gl = 15; put(ARENA, 0); } else put(END);
      const W = col + 2, sup = (r, c) => { for (let i = r + 1; i < 24; i++) if (gnd[c] === i || '#=~'.includes(g[i][c] || ' ')) return i; return -1; };
      const span = (r, c) => { const s = sup(r, c); let L = c, R = c; while (L > 0 && c - L < 8 && sup(r, L - 1) === s) L--; while (R < W && R - c < 8 && sup(r, R + 1) === s) R++; return [L * TS + 4, (R + 1) * TS - 4]; };
      const sp = (type, x, y, o) => { const spec = SE.enemyRegistry[type], el = rng() < eliteP && !spec.tough && type !== 'turret'; b.enemy(type, x, y, { ...o, hp: Math.max(1, Math.round((Math.ceil((spec.hp + hpB) * (1.3 + wIdx * 0.09)) + (el ? 3 : 0)) * 0.9)), speedMult: spM * (el ? 1.2 : 1), speed: (spec.speed || 50) * spM * (el ? 1.2 : 1), elite: el, goldBonus: el ? 3 : 0 }); };
      const grd = cfg.enemies.filter(t => !['turret', 'drone', 'wisp'].includes(t) && (dif > 0.25 || !['golem', 'charger'].includes(t)));
      for (let c = 0; c < W;) { if (gnd[c] == null) { c++; continue; } let e = c; while (e < W && gnd[e] === gnd[c]) e++; const y = gnd[c] * TS; b.ground(c * TS, y, (e - c) * TS, WH - y); for (let x = c * TS + 26; x < e * TS - 26; x += 62 + rng() * 44) { const cc = Math.floor(x / TS); if (!g[gnd[c] - 1][cc] && !g[gnd[c] - 1][cc + 1] && rng() < 0.8) { const pk = PROPS[cfg.biome]; b.prop(pk[Math.floor(rng() * pk.length)], x, y, 0.8 + rng() * 0.5, Math.floor(rng() * 3)); } } c = e; }
      b.data.liquids = []; for (let c = 1; c < W;) { if (gnd[c] != null || gnd[c - 1] == null) { c++; continue; } let e = c; while (e < W && gnd[e] == null) e++; if (e < W && e - c <= 14) b.data.liquids.push({ x: c * TS, y: (Math.max(gnd[c - 1], gnd[e]) + 2) * TS, w: (e - c) * TS, h: WH }); c = e; }
      for (let r = 0; r < 24; r++) for (let c = 0; c < W;) {
        const k = g[r][c]; if (!k) { c++; continue; }
        if ('#=~^'.includes(k)) { let e = c; while (e < W && g[r][e] === k) e++; const x = c * TS, y = r * TS, w = (e - c) * TS; k === '#' ? b.ground(x, y, w, TS) : k === '=' ? b.bridge(x, y, w) : k === '~' ? b.crumble(x, y, w) : b.spikes(x, y + TS, w); c = e; continue; }
        const x = c * TS + 16, yb = (r + 1) * TS, yc = r * TS + 16;
        if (k === 'c') { const s2 = sup(r, c); b.coin(x, s2 > 0 && s2 - r <= 7 ? s2 * TS - 26 : yc); } else if (k === 'h') b.heart(x, yc); else if (k === 's') b.spring(x, yb); else if (k === 'S') b.saw(x, yc, 70, 1.4 + wIdx * 0.1);
        else if (k === 'f') b.flame(x, yb, Math.max(1.9, 3 - wIdx * 0.12), rng() * 2); else if (k === 'd') b.dropper(x, r * TS, sup(r, c) * TS); else if (k === 'm') b.movingX(x - 62, yb, 124, 78, 0.9 + wIdx * 0.07);
        else if (k === 'K') b.checkpoint(x, yb); else if (k === 'T') b.prop('torch', x, yb, 1, 0); else if (k === 'P') b.spawn(x - 14, yb - 38); else if (k === 'G') b.goal(c * TS - 10, yb - 72);
        else if (k === 'e') { const [mn, mx] = span(r, c); sp(grd[Math.floor(rng() * grd.length)], c * TS, yb, { minX: mn, maxX: mx }); }
        else if (k === 'a') sp(cfg.airEnemy, c * TS, r * TS, { minX: Math.max(0, c - 5) * TS, maxX: (c + 6) * TS, ampY: 30, speed: 1.5 });
        else if (k === 't') sp('turret', c * TS, yb, { dir: -1, fireRate: Math.max(1.15, 2.3 - wIdx * 0.14) });
        c++;
      }
      if (!boss) {
        const flat = (c0, w) => { for (let i = 0; i < w; i++) { if (gnd[c0 + i] == null || gnd[c0 + i] !== gnd[c0]) return false; for (let r = gnd[c0] - 4; r < gnd[c0]; r++) { const k = g[r][c0 + i]; if (k && k !== 'c' && k !== 'h') return false; } } return true; };
        const pick = (w, lo, hi) => { for (let n = 0; n < 80; n++) { const c = Math.floor(lo + rng() * (hi - lo)); if (flat(c, w)) return c; } return -1; };
        const run = c => { let L = c, R = c; while (L > 0 && gnd[L - 1] === gnd[c]) L--; while (gnd[R + 1] === gnd[c]) R++; return [L * TS + 4, (R + 1) * TS - 4]; };
        const pool = wIdx < 2 ? ['brute', 'spitter'] : ['brute', 'spitter', 'warden', 'bomber'], nT = 1 + Math.floor(sub * 0.7) + (wIdx > 4 ? 1 : 0);
        for (let i = 0; i < nT; i++) { const c = pick(3, 14, W - 20); if (c < 0) continue; const type = pool[Math.floor(rng() * pool.length)], fl = SE.enemyRegistry[type].flyer, gy = gnd[c] * TS, [mn, mx] = run(c); sp(type, c * TS, fl ? gy - 130 : gy, fl ? { minX: Math.max(0, c - 6) * TS, maxX: (c + 8) * TS, floorY: gy } : { minX: mn, maxX: mx, floorY: gy }); }
        const miniN = (sub === 3 ? 1 : 0) + (sub === 1 && wIdx >= 3 ? 1 : 0);
        for (let i = 0; i < miniN; i++) { const mt = 'mini_' + cfg.bossType, spm = SE.enemyRegistry[mt], c = pick(spm.flyer ? 5 : 9, W * 0.35, W - 24); if (c < 0) continue; const gy = gnd[c] * TS, [mn, mx] = run(c); b.enemy(mt, c * TS, spm.flyer ? gy - 140 : gy, { hp: Math.round(cfg.bossHp * 0.4), minX: spm.flyer ? Math.max(0, c - 7) * TS : mn, maxX: spm.flyer ? (c + 12) * TS : mx, floorY: gy, speedMult: 1, speed: spm.speed, goldBonus: 14 }); }
      }
      if (boss) { const ax = arenaCol * TS; b.boss(cfg.bossType, ax + 435, ARENA_Y, ax + 90, ax + 22 * TS - 76, cfg.bossHp); }
      b.size(W * TS, WH); stages.push(b.build());
    }
    return stages;
  }
  const seededRand = s0 => { let s = s0 % 2147483647; if (s <= 0) s += 2147483646; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; };

  const WORLD_DEFS = [
    ['meadow', ['Sunny Path', 'Clover Bridge', 'Hopper Hollow', 'Breeze Gap', 'King Slime Keep'], ['slime', 'hopper', 'drone', 'wisp'], 'drone', 'boss_slime'],
    ['cavern', ['Amber Entry', 'Crumbled Hall', 'Lantern Lift', 'Ember Gorge', 'Magma Sanctum'], ['slime', 'hopper', 'turret', 'charger', 'golem'], 'drone', 'boss_magma'],
    ['glacier', ['Frost Ridge', 'Icicle Step', 'Snowfall Run', 'Glacier Arch', 'Yeti Peak'], ['slime', 'hopper', 'turret', 'charger', 'golem'], 'wisp', 'boss_frost'],
    ['mars', ['Dusty Landing', 'Red Crater', 'Phobos Rise', 'Rover Ridge', 'The Gambit Arena'], ['slime', 'hopper', 'drone', 'turret', 'charger'], 'drone', 'boss_alien'],
    ['citadel', ['Iron Gate', 'Star Walkway', 'Tower Leap', 'Knight Courtyard', 'Oath Keep'], ['slime', 'drone', 'wisp', 'turret', 'charger', 'golem'], 'wisp', 'boss_knight'],
    ['volcano', ['Ash Trail', 'Lava Bridge', 'Cinder Shaft', 'Magma Falls', 'Dragon Sanctum'], ['hopper', 'drone', 'turret', 'charger', 'golem'], 'drone', 'boss_dragon'],
    ['swamp', ['Murk Landing', 'Frog Hollow', 'Sporefall Bridge', 'Rotroot Run', 'Matriarch Lair'], ['slime', 'hopper', 'wisp', 'turret', 'charger'], 'wisp', 'boss_bog'],
    ['desert', ['Dune Gate', 'Scarab Wells', 'Mirage Steps', 'Tomb Ascent', "Pharaoh's Vault"], ['hopper', 'drone', 'turret', 'charger', 'golem'], 'drone', 'boss_pharaoh'],
    ['abyss', ['Tidal Shallows', 'Coral Maze', 'Pressure Drop', 'Whale Road', 'Kraken Trench'], ['slime', 'wisp', 'turret', 'charger', 'golem'], 'wisp', 'boss_kraken'],
    ['void', ['Rift Gate', 'Shard Stairs', 'Gravity Break', 'Starforge Run', 'The Void Throne'], ['drone', 'wisp', 'turret', 'charger', 'golem'], 'drone', 'boss_void']
  ];
  // Boss HP rises linearly per world (knight is the deliberate tank)
  const LEVEL_DEFS = WORLD_DEFS.flatMap(([biome, names, enemies, airEnemy, bossType], i) => buildTileStages({ biome, names, enemies, airEnemy, bossType, bossHp: Math.round(((bossType === 'boss_knight' ? 220 : 24 + i * 14) * 0.9) / 5) * 5 }));
  const TOTAL_LEVELS = LEVEL_DEFS.length;


  // =========================================================================
  // AUTO-SAVE & 1-COIN SHOP ECONOMY
  // =========================================================================
  const STORAGE_KEY = 'skyward_run_save_v5';
  function defaultSave() {
    return {
      stars: new Array(TOTAL_LEVELS).fill(0),
      gold: 0,
      upgrades: { damage: 1, speed: 1, health: 0, magnet: 0, shields: 0, regen: 0, resistance: 0, crit: 0, vamp: 0, skystep: 0, quick: 0, rush: 0, cloak: 0, wind: 0 }
    };
  }
  function loadSave() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const p = JSON.parse(raw);
        const def = defaultSave();
        const stars = Array.isArray(p.stars) ? p.stars.slice(0, TOTAL_LEVELS) : def.stars;
        while (stars.length < TOTAL_LEVELS) stars.push(0);
        return { stars, gold: Math.max(0, Number(p.gold) || 0), upgrades: { ...def.upgrades, ...(p.upgrades || {}) } };
      }
    } catch (_) {}
    return defaultSave();
  }
  const saveData = loadSave();

  let saveFlashTimer = null;
  function persistSave() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(saveData)); } catch (_) {}
    const tag = document.getElementById('save-status');
    if (tag) {
      tag.textContent = '● Saved'; tag.style.color = '#4ade80';
      if (saveFlashTimer) clearTimeout(saveFlashTimer);
      saveFlashTimer = setTimeout(() => { tag.textContent = '● Auto-saved'; tag.style.color = '#86efac'; }, 900);
    }
  }

  // Live-tunable upgrade config (edited via the in-game Debug Tool)
  const DEFAULT_TUNE = {
    damage:  { max: 5, power: 1, label: 'Damage per lv' },
    speed:   { max: 5, power: 20, label: 'Speed per lv' },
    health:  { max: 5, power: 1, label: 'Hearts per lv' },
    resist:  { max: 5, power: 10, label: '% reduction/lv' },
    shield:  { max: 3, power: 1, label: 'Shields per lv' },
    regen:   { max: 3, power: 1, label: 'Regen step' },
    magnet:  { max: 3, power: 44, label: 'Radius per lv' },
    quick:   { max: 4, power: 12, label: '% faster/lv' },
    cloak:   { max: 3, power: 0.25, label: 'Sec invuln/lv' },
    crit:    { max: 5, power: 8, label: '% crit/lv' },
    vamp:    { max: 3, power: 1, label: 'Vamp tier' },
    rush:    { max: 3, power: 1, label: 'Coins/pickup' },
    skystep: { max: 2, power: 1, label: 'Extra jumps/lv' },
    wind:    { max: 2, power: 1, label: 'Revives/lv' }
  };
  let tuneCfg = JSON.parse(JSON.stringify(DEFAULT_TUNE));
  const T = k => tuneCfg[k] || DEFAULT_TUNE[k];

  const getMaxHP = () => Math.max(2, Math.round((5 + (saveData.upgrades.health || 0) * T('health').power) * 2)); // stored in half-hearts
  const getPlayerDamage = () => Math.max(0.5, Math.round((1 + ((saveData.upgrades.damage || 1) - 1) * T('damage').power) * 10) / 10);
  const getMoveSpeed = () => 225 + Math.round(((saveData.upgrades.speed || 1) - 1) * T('speed').power);
  const getMagnetRadius = () => (saveData.upgrades.magnet || 0) * T('magnet').power;
  const getMaxShield = () => Math.round((saveData.upgrades.shields || 0) * T('shield').power);
  const getRegenInterval = () => { const r = saveData.upgrades.regen || 0; const base = [22, 15, 10, 7][Math.min(3, r)]; return r > 0 ? Math.max(1, Math.round((base / Math.max(0.25, T('regen').power)) * 10) / 10) : base; };

  // Prices calibrated for +1 coin per pickup
  const SHOP_ITEMS = [
    { key: 'shield', title: 'Rechargeable Shield', desc: 'Blocks hits first & auto-refills every level (up to 3).', get max() { return T('shield').max; }, level: () => saveData.upgrades.shields, cost: () => [42, 72, 114][saveData.upgrades.shields] || 114, buy: () => { saveData.upgrades.shields = Math.min(T('shield').max, saveData.upgrades.shields + 1); if (player) player.shield = saveData.upgrades.shields; } },
    { key: 'regen', title: 'Health Recharge', desc: 'Speeds up free 22s heart regen to 15s / 10s / 7s.', get max() { return T('regen').max; }, level: () => saveData.upgrades.regen, cost: () => [60, 102, 156][saveData.upgrades.regen] || 156, buy: () => { saveData.upgrades.regen = Math.min(T('regen').max, saveData.upgrades.regen + 1); } },
    { key: 'damage', title: 'Stomp & Dash Power', desc: '+1 damage per hit to enemies & bosses.', get max() { return T('damage').max; }, level: () => saveData.upgrades.damage, cost: () => [45, 75, 114, 156][saveData.upgrades.damage - 1] || 156, buy: () => { saveData.upgrades.damage = Math.min(T('damage').max, saveData.upgrades.damage + 1); } },
    { key: 'speed', title: 'Swift Boots', desc: 'Smoothly boosts movement speed (+20/lv).', get max() { return T('speed').max; }, level: () => saveData.upgrades.speed, cost: () => [42, 72, 102, 144][saveData.upgrades.speed - 1] || 144, buy: () => { saveData.upgrades.speed = Math.min(T('speed').max, saveData.upgrades.speed + 1); } },
    { key: 'health', title: 'Extra Heart', desc: 'Adds +1 permanent max heart (up to 10 hearts).', get max() { return T('health').max; }, level: () => saveData.upgrades.health, cost: () => [40, 70, 110, 160, 230][saveData.upgrades.health] || 230, buy: () => { saveData.upgrades.health = Math.min(T('health').max, saveData.upgrades.health + 1); } },
    { key: 'resist', title: 'Resistance', desc: 'Reduces all damage you take by 10% per level (up to 50%).', get max() { return T('resist').max; }, level: () => saveData.upgrades.resistance, cost: () => [50, 85, 130, 185, 260][saveData.upgrades.resistance] || 260, buy: () => { saveData.upgrades.resistance = Math.min(T('resist').max, saveData.upgrades.resistance + 1); } },
    { key: 'quick', title: 'Quick Dash', desc: 'Late-game: dash recharges 12% faster per level.', get max() { return T('quick').max; }, level: () => saveData.upgrades.quick || 0, cost: () => [215, 355, 545, 765][saveData.upgrades.quick || 0] || 765, buy: () => { saveData.upgrades.quick = Math.min(T('quick').max, (saveData.upgrades.quick || 0) + 1); } },
    { key: 'cloak', title: 'Phantom Cloak', desc: 'Late-game: +0.25s invulnerability after every hit, per level.', get max() { return T('cloak').max; }, level: () => saveData.upgrades.cloak || 0, cost: () => [300, 555, 850][saveData.upgrades.cloak || 0] || 850, buy: () => { saveData.upgrades.cloak = Math.min(T('cloak').max, (saveData.upgrades.cloak || 0) + 1); } },
    { key: 'crit', title: 'Critical Strikes', desc: 'Late-game: +8% chance per level to deal double damage.', get max() { return T('crit').max; }, level: () => saveData.upgrades.crit || 0, cost: () => [255, 425, 640, 895, 1190][saveData.upgrades.crit || 0] || 1190, buy: () => { saveData.upgrades.crit = Math.min(T('crit').max, (saveData.upgrades.crit || 0) + 1); } },
    { key: 'vamp', title: 'Vampiric Edge', desc: 'Late-game: heal half a heart every 8 / 5 / 3 kills.', get max() { return T('vamp').max; }, level: () => saveData.upgrades.vamp || 0, cost: () => [340, 595, 935][saveData.upgrades.vamp || 0] || 935, buy: () => { saveData.upgrades.vamp = Math.min(T('vamp').max, (saveData.upgrades.vamp || 0) + 1); } },
    { key: 'rush', title: 'Gold Rush', desc: 'Late-game: +1 coin per pickup and +20% enemy gold, per level.', get max() { return T('rush').max; }, level: () => saveData.upgrades.rush || 0, cost: () => [425, 765, 1190][saveData.upgrades.rush || 0] || 1190, buy: () => { saveData.upgrades.rush = Math.min(T('rush').max, (saveData.upgrades.rush || 0) + 1); } },
    { key: 'skystep', title: 'Sky Step', desc: 'Late-game: +1 extra air jump per level (up to triple/quad jump).', get max() { return T('skystep').max; }, level: () => saveData.upgrades.skystep || 0, cost: () => [510, 935][saveData.upgrades.skystep || 0] || 935, buy: () => { saveData.upgrades.skystep = Math.min(T('skystep').max, (saveData.upgrades.skystep || 0) + 1); } },
    { key: 'wind', title: 'Second Wind', desc: 'Late-game: survive a killing blow once per level per charge (revive at 2 hearts).', get max() { return T('wind').max; }, level: () => saveData.upgrades.wind || 0, cost: () => [680, 1275][saveData.upgrades.wind || 0] || 1275, buy: () => { saveData.upgrades.wind = Math.min(T('wind').max, (saveData.upgrades.wind || 0) + 1); } },
    { key: 'magnet', title: 'Coin Magnet', desc: 'Pulls nearby coins straight to you.', get max() { return T('magnet').max; }, level: () => saveData.upgrades.magnet, cost: () => [54, 90, 135][saveData.upgrades.magnet] || 135, buy: () => { saveData.upgrades.magnet = Math.min(T('magnet').max, saveData.upgrades.magnet + 1); } }
  ];

  // =========================================================================
  // WEB AUDIO SYNTHESIZER
  // =========================================================================
  const AudioSys = (() => {
    let ctx = null, muted = false, coinCombo = 0, lastCoinTime = 0;
    function unlock() {
      if (!ctx) { const AC = window.AudioContext || window.webkitAudioContext; if (AC) ctx = new AC(); }
      if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    }
    function setMuted(m) { muted = m; updateMuteIcon(); }
    function isMuted() { return muted; }
    function tone(freq, endFreq, dur, type = 'triangle', vol = 0.12, delay = 0) {
      if (muted || !ctx) return;
      const now = ctx.currentTime + delay;
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.type = type; osc.frequency.setValueAtTime(freq, now);
      if (endFreq !== null && endFreq !== freq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + dur);
      gain.gain.setValueAtTime(0.0001, now); gain.gain.linearRampToValueAtTime(vol, now + 0.01); gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(gain); gain.connect(ctx.destination); osc.start(now); osc.stop(now + dur + 0.02);
    }
    return {
      unlock, setMuted, isMuted,
      jump() { tone(240, 540, 0.12, 'triangle', 0.13); },
      doubleJump() { tone(360, 740, 0.13, 'sine', 0.12); },
      dash() { tone(500, 150, 0.13, 'sawtooth', 0.065); },
      coin() {
        const now = performance.now();
        coinCombo = (now - lastCoinTime < 680) ? Math.min(coinCombo + 1, 7) : 0;
        lastCoinTime = now;
        const base = 760 + coinCombo * 70;
        tone(base, base * 1.25, 0.075, 'sine', 0.11);
        tone(base * 1.5, base * 1.5, 0.12, 'sine', 0.08, 0.045);
      },
      enemyHit() { tone(240, 120, 0.09, 'square', 0.09); tone(150, 90, 0.1, 'triangle', 0.12); },
      enemyDefeat() { tone(190, 460, 0.12, 'square', 0.08); tone(120, 55, 0.14, 'triangle', 0.16); },
      bossIntro() {
        tone(98, 65, 0.55, 'sawtooth', 0.12, 0);
        tone(146, 110, 0.45, 'triangle', 0.14, 0.05);
        [196, 233, 294, 392].forEach((n, i) => tone(n, n * 1.03, 0.34, 'sawtooth', 0.075, 0.38 + i * 0.14));
      },
      bossRoar() {
        tone(180, 52, 0.42, 'sawtooth', 0.15, 0);
        tone(110, 44, 0.46, 'triangle', 0.16, 0.04);
      },
      bossDefeat() { [220, 330, 440, 660, 880].forEach((n, i) => tone(n, n * 1.1, 0.22, 'triangle', 0.14, i * 0.08)); },
      hurt() { tone(210, 72, 0.22, 'sawtooth', 0.13); },
      shieldBreak() { tone(920, 260, 0.16, 'sine', 0.14); },
      buy() { tone(587, 587, 0.08, 'triangle', 0.12); tone(880, 1175, 0.16, 'sine', 0.12, 0.07); },
      error() { tone(180, 130, 0.12, 'sawtooth', 0.08); },
      spring() { tone(210, 640, 0.19, 'sine', 0.14); },
      heal() { tone(523, 523, 0.09, 'sine', 0.11); tone(784, 987, 0.16, 'sine', 0.12, 0.09); },
      checkpoint() { tone(523, 523, 0.09, 'triangle', 0.11); tone(659, 659, 0.09, 'triangle', 0.11, 0.08); tone(1046, 1046, 0.22, 'sine', 0.12, 0.16); },
      shoot() { tone(310, 140, 0.11, 'square', 0.045); },
      golemSlam() { tone(110, 42, 0.28, 'sawtooth', 0.12); tone(75, 36, 0.3, 'triangle', 0.15); },
      flame() { tone(240, 95, 0.22, 'sawtooth', 0.04); },
      dropper() { tone(680, 220, 0.14, 'triangle', 0.06); },
      crumble() { tone(155, 70, 0.15, 'sawtooth', 0.055); },
      levelClear() { [523, 659, 784, 1046].forEach((n, i) => tone(n, n, i === 3 ? 0.32 : 0.11, 'triangle', 0.13, i * 0.09)); },
      gameOver() { [392, 349, 311, 262].forEach((n, i) => tone(n, n * 0.94, 0.2, 'triangle', 0.13, i * 0.14)); },
      alert() { tone(600, 820, 0.07, 'square', 0.045); }
    };
  })();

  // =========================================================================
  // PHYSICS CONSTANTS
  // =========================================================================
  const GRAVITY = 1280;
  const MAX_FALL = 640;
  const ACCEL_GROUND = 1850;
  const ACCEL_AIR = 1250;
  const FRICTION_GROUND = 1700;
  const FRICTION_AIR = 340;
  const JUMP_VEL = -565;
  const DJUMP_VEL = -520;
  const SPRING_VEL = -760;
  const DASH_SPEED = 490;
  const DASH_DURATION = 0.16;
  const DASH_COOLDOWN = 0.85;
  const COYOTE_TIME = 0.13;
  const JUMP_BUFFER = 0.14;

  // =========================================================================
  // DOM & RUNTIME STATE
  // =========================================================================
  const canvas = document.getElementById('gameCanvas');
  let ctx = canvas.getContext('2d', { alpha: false });
  const wrap = document.getElementById('game-wrap');
  const hudHearts = document.getElementById('hud-hearts');
  const hudShieldPill = document.getElementById('hud-shield-pill');
  const hudShields = document.getElementById('hud-shields');
  const hudCoins = document.getElementById('hud-coins');
  const hudLevel = document.getElementById('hud-level');
  const bossBar = document.getElementById('boss-bar');
  const bossNameEl = document.getElementById('boss-name');
  const bossHpText = document.getElementById('boss-hp-text');
  const bossBarFill = document.getElementById('boss-bar-fill');
  const bossTicksEl = document.getElementById('boss-ticks');
  const bossPhaseBadge = document.getElementById('boss-phase-badge');
  const bossFlashEl = document.getElementById('boss-flash');
  const cutsceneCard = document.getElementById('cutscene-card');
  const csKicker = document.getElementById('cs-kicker');
  const csTitle = document.getElementById('cs-title');
  const csSub = document.getElementById('cs-sub');
  const levelBanner = document.getElementById('level-banner');

  const overlayTitle = document.getElementById('overlay-title');
  const overlayShop = document.getElementById('overlay-shop');
  const overlayPause = document.getElementById('overlay-pause');
  const overlayComplete = document.getElementById('overlay-complete');
  const overlayGameOver = document.getElementById('overlay-gameover');
  const levelScroll = document.getElementById('level-scroll');
  const shopList = document.getElementById('shop-list');
  const btnStart = document.getElementById('btn-start');
  const menuGold = document.getElementById('menu-gold');
  const shopGold = document.getElementById('shop-gold');
  const btnShopDebit = document.getElementById('btn-shop-debit');
  let tempInfiniteGold = false;
  if (btnShopDebit) {
    btnShopDebit.addEventListener('click', () => {
      AudioSys.unlock();
      tempInfiniteGold = !tempInfiniteGold;
      btnShopDebit.classList.toggle('active', tempInfiniteGold);
      btnShopDebit.textContent = tempInfiniteGold ? '💳 Debit: ON' : '💳 Debit: OFF';
      renderShop();
    });
  }
  const shopDot = document.getElementById('shop-dot');
  const totalStarsLabel = document.getElementById('total-stars-label');
  const btnTouchDown = document.getElementById('t-down');

  let viewW = 960, viewH = 540, rafId = null, lastTime = 0;
  let skyGradCache = null, skyGradTheme = null, skyGradH = 0;
  let lastHud = { hp: -1, maxHp: -1, shields: -1, gold: -1, level: -1 };
  let lastDropVisible = false;

  let gameMode = 'title', shopReturnMode = 'title';
  let selectedLevel = 0, currentLevelIndex = 0, level = null;
  let hitstop = 0, shakeMag = 0, shakeX = 0, shakeY = 0, bannerTimer = 0, levelCoinsCollected = 0;
  let rings = [], beams = [], bossFlashAlpha = 0, bossFlashColor = '#ffffff';
  let cutscene = { active: false, kind: '', timer: 0, duration: 0, boss: null, fxStep: 0, burstTimer: 0 };

  let cam = { x: 0, y: 0 }, player = null;
  let platforms = [], springs = [], spikes = [], saws = [], flames = [], droppers = [];
  let checkpoints = [], hearts = [], coins = [], enemies = [], puzzles = [], props = [], projectiles = [], shockwaves = [];
  let particles = [], popups = [], ambients = [], starsBg = [], clouds = [];
  let respawnPoint = { x: 80, y: 455 };
  let liquids = [], hazards = [], delayed = [];

  const keys = { left: false, right: false, downHeld: false, jumpHeld: false, jumpPressed: false, dashPressed: false };
  let jumpBufferTimer = 0, dropThroughTimer = 0;

  function clearInputs() {
    keys.left = keys.right = keys.downHeld = keys.jumpHeld = keys.jumpPressed = keys.dashPressed = false;
    jumpBufferTimer = 0; dropThroughTimer = 0;
    document.querySelectorAll('.touch-btn.pressed').forEach(el => el.classList.remove('pressed'));
    if (btnTouchDown) { btnTouchDown.classList.remove('visible'); lastDropVisible = false; }
  }

  function resizeCanvas() {
    viewW = wrap.clientWidth || window.innerWidth;
    viewH = wrap.clientHeight || window.innerHeight;
    canvas.width = viewW; canvas.height = viewH;
    skyGradCache = null;
  }

  function showBanner(text, dur = 2.0) {
    levelBanner.textContent = text;
    levelBanner.classList.add('show');
    bannerTimer = dur;
  }

  function updateMuteIcon() {
    const el = document.getElementById('icon-sound');
    if (!el) return;
    el.innerHTML = AudioSys.isMuted()
      ? '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><line x1="23" y1="9" x2="17" y2="15"></line><line x1="17" y1="9" x2="23" y2="15"></line>'
      : '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path>';
  }

  function canAffordAny() {
    return SHOP_ITEMS.some(it => it.level() < it.max && saveData.gold >= it.cost());
  }

  function getBossMaxPhases(e) {
    return SkywardEngine.enemyRegistry[e.type]?.maxPhases || 1;
  }
  function getBossPhase(e) {
    const maxP = getBossMaxPhases(e);
    if (maxP <= 1) return 1;
    const pct = Math.max(0, e.hp / e.maxHp);
    const step = 1 / maxP;
    for (let p = maxP; p >= 2; p--) {
      if (pct <= 1 - (p - 1) * step) return p;
    }
    return 1;
  }

  function triggerBossFlash(color = '#ffffff', alpha = 0.62) {
    bossFlashColor = color;
    bossFlashAlpha = Math.max(bossFlashAlpha, alpha);
    bossFlashEl.style.background = color;
    bossFlashEl.style.opacity = bossFlashAlpha.toFixed(2);
  }

  function spawnRing(x, y, maxR, color = '#fde047', lineWidth = 5, life = 0.55) {
    rings.push({ x, y, r: 10, maxR, color, lineWidth, life, maxLife: life });
  }

  function spawnBeam(x, color = '#ef4444', width = 64, life = 0.5) {
    const bm = { x, color, width, life, maxLife: life }; beams.push(bm); return bm;
  }

  function startBossCutscene(kind, boss) {
    if (!boss) return;
    const spec = SkywardEngine.enemyRegistry[boss.type] || {};
    const worldNum = Math.floor(currentLevelIndex / 5) + 1;
    cutscene = { active: true, kind, timer: 0, duration: kind === 'intro' ? 2.7 : 1.65, boss, fxStep: 0, burstTimer: 0 };
    document.body.classList.add('cutscene-active');
    clearInputs();
    if (kind === 'intro') {
      const mp = getBossMaxPhases(boss);
      csKicker.textContent = `WORLD ${worldNum} BOSS • ${mp} ${mp === 1 ? 'PHASE' : 'PHASES'}`;
      csTitle.textContent = spec.title || 'BOSS';
      csSub.textContent = spec.subtitle || '';
      cutsceneCard.classList.add('show');
      AudioSys.bossIntro();
      triggerBossFlash(spec.accent || '#ef4444', 0.45);
      const bx = boss.x + boss.w / 2, by = boss.isFlyer ? boss.y + boss.h / 2 : boss.y - boss.h / 2;
      spawnBeam(bx, spec.accent || '#ef4444', 90, 0.7);
      spawnRing(bx, by, 170, spec.accent || '#fde047', 6, 0.7);
      spawnParticles(bx, by, 26, spec.accent || '#fde047', 220, 5, 110);
      shakeMag = 9;
    } else {
      csKicker.textContent = 'VICTORY';
      csTitle.textContent = `${spec.title || 'BOSS'} DEFEATED`;
      csSub.textContent = 'Goal Portal Unlocked!';
      cutsceneCard.classList.add('show');
      AudioSys.bossDefeat();
      triggerBossFlash('#fef08a', 0.65);
      shakeMag = 14;
    }
  }

  function endCutscene() {
    if (!cutscene.active) return;
    cutscene.active = false;
    document.body.classList.remove('cutscene-active');
    cutsceneCard.classList.remove('show');
    if (cutscene.kind === 'intro' && cutscene.boss) {
      showBanner(`FIGHT: ${SkywardEngine.enemyRegistry[cutscene.boss.type]?.title || 'BOSS'}`, 1.7);
    } else if (cutscene.kind === 'defeat') {
      showBanner('Portal Unlocked!', 2.0);
    }
    updateBossBar();
  }

  let lastBossState = { show: false, hp: -1, maxHp: -1, ph: -1, type: '' };
  function updateBossBar() {
    const boss = enemies.find(e => e.isBoss && e.alive);
    const show = !!(boss && gameMode === 'playing' && !cutscene.active);
    if (!show) {
      if (lastBossState.show) { lastBossState.show = false; bossBar.classList.remove('show'); }
      return;
    }
    const ph = boss.bossPhase || getBossPhase(boss);
    if (lastBossState.show && lastBossState.hp === boss.hp && lastBossState.maxHp === boss.maxHp && lastBossState.ph === ph && lastBossState.type === boss.type) return;
    lastBossState.show = true; lastBossState.hp = boss.hp; lastBossState.maxHp = boss.maxHp; lastBossState.ph = ph; lastBossState.type = boss.type;
    bossBar.classList.add('show');
    const mp = getBossMaxPhases(boss);
    bossNameEl.textContent = SkywardEngine.enemyRegistry[boss.type]?.title || 'BOSS';
    bossPhaseBadge.textContent = mp === 1 ? 'BOSS' : (ph === 4 ? 'P4 INFERNO' : ph === 3 ? 'P3 FURY' : ph === 2 ? 'P2 ENRAGED' : `P1/${mp}`);
    bossPhaseBadge.className = ph > 1 ? `p${ph}` : '';
    bossHpText.textContent = `${boss.hp}/${boss.maxHp}`;
    bossBarFill.style.width = `${Math.max(0, (boss.hp / boss.maxHp) * 100)}%`;
    bossBarFill.className = ph > 1 ? `p${ph}` : '';
    if (bossTicksEl.dataset.mp !== String(mp)) {
      bossTicksEl.dataset.mp = String(mp);
      let tHtml = '';
      for (let i = 1; i < mp; i++) tHtml += `<span class="boss-tick" style="left:${(i / mp) * 100}%"></span>`;
      bossTicksEl.innerHTML = tHtml;
    }
  }

  function updateHUD(force = false) {
    if (!player || !level) return;
    const maxHp = getMaxHP();
    if (force || lastHud.hp !== player.hp || lastHud.maxHp !== maxHp) {
      lastHud.hp = player.hp; lastHud.maxHp = maxHp;
      let hHtml = '';
      for (let i = 0; i < maxHp / 2; i++) hHtml += heartSvg(player.hp >= i * 2 + 2 ? 2 : player.hp >= i * 2 + 1 ? 1 : 0);
      hudHearts.innerHTML = hHtml;
    }
    const sh = player.shield || 0;
    const maxSh = getMaxShield();
    if (force || lastHud.shields !== sh || lastHud.maxSh !== maxSh) {
      lastHud.shields = sh; lastHud.maxSh = maxSh;
      hudShields.textContent = maxSh > 0 ? `${sh}/${maxSh}` : '0';
      hudShieldPill.classList.toggle('show', maxSh > 0);
      hudShieldPill.style.opacity = sh > 0 ? '1' : '0.45';
    }
    if (force || lastHud.gold !== saveData.gold) {
      lastHud.gold = saveData.gold;
      hudCoins.textContent = saveData.gold.toLocaleString();
      menuGold.textContent = saveData.gold.toLocaleString();
      shopGold.textContent = saveData.gold.toLocaleString();
      shopDot.classList.toggle('show', canAffordAny());
    }
    if (force || lastHud.level !== currentLevelIndex) {
      lastHud.level = currentLevelIndex;
      hudLevel.textContent = `LVL ${currentLevelIndex + 1}`;
    }
    updateBossBar();
  }

  function _hexRgba(hex, a) {
    const n = _parseHex(hex);
    if (n < 0) return `rgba(30,41,59,${a})`;
    return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
  }

  function renderLevelMenu() {
    levelScroll.innerHTML = '';
    const earnedTotal = saveData.stars.reduce((a, b) => a + (b || 0), 0);
    const wonCount = saveData.stars.filter(s => (s || 0) > 0).length;
    const bossesWon = LEVEL_DEFS.filter((lv, i) => lv.isBossLevel && (saveData.stars[i] || 0) > 0).length;
    const totalBosses = LEVEL_DEFS.filter(lv => lv.isBossLevel).length;
    const spEl = document.getElementById('menu-stars-pill');
    const wpEl = document.getElementById('menu-won-pill');
    const bpEl = document.getElementById('menu-bosses-pill');
    if (spEl) spEl.textContent = `★ ${earnedTotal}/${TOTAL_LEVELS * 3} Stars`;
    if (wpEl) wpEl.textContent = `✓ ${wonCount}/${TOTAL_LEVELS} Won`;
    if (bpEl) bpEl.textContent = `👑 ${bossesWon}/${totalBosses} Bosses`;
    menuGold.textContent = saveData.gold.toLocaleString();
    shopDot.classList.toggle('show', canAffordAny());

    SkywardEngine.worlds.forEach((wCfg, wIdx) => {
      const bio = SkywardEngine.biomes[wCfg.biome];
      let wStars = 0;
      const wMax = wCfg.names.length * 3;
      for (let sub = 0; sub < wCfg.names.length; sub++) wStars += (saveData.stars[wIdx * 5 + sub] || 0);

      const sec = document.createElement('div');
      sec.className = 'world-section';
      sec.style.setProperty('--w-top', _hexRgba(bio.skyTop, 0.72));
      sec.style.setProperty('--w-mid', _hexRgba(bio.skyMid, 0.52));
      sec.style.setProperty('--w-border', _hexRgba(bio.dotColor, 0.55));
      sec.style.setProperty('--w-accent', bio.platTopHi || bio.dotColor);
      sec.style.setProperty('--w-tile-border', _hexRgba(bio.platTopHi || bio.dotColor, 0.38));
      sec.style.setProperty('--w-tile-bg', 'rgba(9, 13, 28, 0.54)');
      sec.style.setProperty('--w-tile-hover', _hexRgba(bio.dotColor, 0.32));
      sec.style.setProperty('--w-tile-sel', _hexRgba(bio.dotColor, 0.42));

      sec.innerHTML = `<div class="world-heading"><span class="world-title-left"><span class="world-dot" style="background:${bio.dotColor};color:${bio.dotColor};"></span><span>${bio.worldName}</span></span><span class="world-progress">★ ${wStars}/${wMax}</span></div>`;

      const grid = document.createElement('div');
      grid.className = 'level-grid';
      for (let sub = 0; sub < wCfg.names.length; sub++) {
        const idx = wIdx * 5 + sub;
        const lv = LEVEL_DEFS[idx];
        const st = saveData.stars[idx] || 0;
        const tile = document.createElement('button');
        tile.type = 'button';
        tile.title = `Level ${idx + 1}: ${lv.name}`;
        tile.className = 'level-tile' + (lv.isBossLevel ? ' boss-tile' : '') + (st > 0 ? ' won' : '') + (idx === selectedLevel ? ' selected' : '');
        const starsHtml = '★'.repeat(st) + `<span class="st-empty">${'☆'.repeat(3 - st)}</span>`;
        tile.innerHTML = `${lv.isBossLevel ? '<span class="boss-tag">BOSS</span>' : ''}<span class="lv-num">${idx + 1}</span><span class="lv-stars">${starsHtml}</span>`;
        tile.addEventListener('click', () => {
          AudioSys.unlock();
          selectedLevel = idx;
          renderLevelMenu();
          loadLevel(idx);
        });
        grid.appendChild(tile);
      }
      sec.appendChild(grid);
      levelScroll.appendChild(sec);
    });
    btnStart.textContent = `Play Level ${selectedLevel + 1}`;
  }

  function renderShop() {
    shopGold.textContent = tempInfiniteGold ? '∞' : saveData.gold.toLocaleString();
    if (btnShopDebit) {
      btnShopDebit.classList.toggle('active', tempInfiniteGold);
      btnShopDebit.textContent = tempInfiniteGold ? '💳 Debit: ON' : '💳 Debit: OFF';
    }
    shopList.innerHTML = '';
    SHOP_ITEMS.forEach(item => {
      const lv = item.level(), maxed = lv >= item.max, price = item.cost();
      const canBuy = !maxed && (tempInfiniteGold || saveData.gold >= price);
      const row = document.createElement('div');
      row.className = 'shop-item';
      row.innerHTML = `
        <div class="shop-info">
          <div class="shop-title">${item.title} <span class="shop-lvl">${item.key === 'shield' ? `${lv}/${item.max}` : `Lv ${lv}/${item.max}`}</span></div>
          <div class="shop-desc">${item.desc}</div>
        </div>
        <button class="buy-btn" ${canBuy ? '' : 'disabled'}>${maxed ? 'MAX' : `<span class="coin-dot" style="width:11px;height:11px;"></span>${price}`}</button>
      `;
      row.querySelector('button').addEventListener('click', () => {
        AudioSys.unlock();
        if (maxed || (!tempInfiniteGold && saveData.gold < price)) { AudioSys.error(); return; }
        if (!tempInfiniteGold) saveData.gold -= price;
        item.buy(); persistSave(); AudioSys.buy();
        if (player && item.key === 'health') player.hp = Math.min(getMaxHP(), player.hp + 2);
        renderShop(); updateHUD(true);
      });
      shopList.appendChild(row);
    });
  }


  // =========================================================================
  // GAME DEBUG TOOL (Damage Table, Live Mob Gallery, Upgrade Tuner)
  // =========================================================================
  const overlayDebug = document.getElementById('overlay-debug');
  const dbgBody = document.getElementById('dbg-body');
  let dbgTab = 'dmg', dbgReturnMode = 'shop', dbgRaf = 0, dbgCanvases = [];

  function openDebug(retMode) {
    dbgReturnMode = retMode || 'shop';
    overlayDebug.classList.remove('hidden');
    renderDebugTab();
  }
  function closeDebug() {
    if (dbgRaf) { cancelAnimationFrame(dbgRaf); dbgRaf = 0; }
    overlayDebug.classList.add('hidden');
    if (dbgReturnMode === 'shop') renderShop();
    updateHUD(true);
  }

  function renderDebugTab() {
    if (dbgRaf) { cancelAnimationFrame(dbgRaf); dbgRaf = 0; }
    dbgCanvases = [];
    document.querySelectorAll('.dbg-tab').forEach(b => b.classList.toggle('active', b.dataset.tab === dbgTab));
    const reg = SkywardEngine.enemyRegistry;
    const resLv = saveData.upgrades.resistance || 0;
    const resPct = Math.min(95, resLv * T('resist').power);
    const curDmg = getPlayerDamage();
    const curMaxHp = getMaxHP();

    if (dbgTab === 'dmg') {
      const rows = Object.keys(reg).map(k => {
        const sp = reg[k];
        const cat = sp.isBoss ? 'boss' : sp.miniOf ? 'mini' : sp.tough ? 'tough' : 'reg';
        const catLabel = sp.isBoss ? 'Boss' : sp.miniOf ? 'Mini-Boss' : sp.tough ? 'Tough' : 'Regular';
        const baseD = Math.max(1, Math.round((sp.dmg || 1) * 0.9 * 2) / 2);
        const netD = resLv > 0 ? Math.max(1, Math.round(baseD * (1 - resPct / 100) * 2) / 2) : baseD;
        return `<tr>
          <td><strong>${sp.title || k}</strong><div style="font-size:10px;color:#94a3b8">${k}</div></td>
          <td><span class="dbg-badge dbg-b-${cat}">${catLabel}</span></td>
          <td>${sp.hp || 1}</td>
          <td>${baseD} <span style="color:#94a3b8">(${(baseD/2).toFixed(2)}♥)</span></td>
          <td style="color:#fde68a;font-weight:700">${netD} <span style="color:#94a3b8">(${(netD/2).toFixed(2)}♥)</span></td>
          <td>${sp.w}×${sp.h}</td>
        </tr>`;
      }).join('');
      dbgBody.innerHTML = `
        <div class="dbg-summary">
          <div class="dbg-stat">Your Hit Damage (Lv ${saveData.upgrades.damage}/${T('damage').max})<b>${curDmg} dmg</b></div>
          <div class="dbg-stat">Crit Chance (Lv ${saveData.upgrades.crit||0}/${T('crit').max})<b>+${(saveData.upgrades.crit||0)*T('crit').power}% (×2 dmg)</b></div>
          <div class="dbg-stat">Resistance (Lv ${resLv}/${T('resist').max})<b>−${resPct.toFixed(1)}% dmg taken</b></div>
          <div class="dbg-stat">Max Health (Lv ${saveData.upgrades.health}/${T('health').max})<b>${(curMaxHp/2).toFixed(1)}♥ (${curMaxHp} half)</b></div>
          <div class="dbg-stat">Move Speed (Lv ${saveData.upgrades.speed}/${T('speed').max})<b>${getMoveSpeed()} px/s</b></div>
          <div class="dbg-stat">Shields / Regen<b>${getMaxShield()}🛡 · ${getRegenInterval()}s/half♥</b></div>
        </div>
        <div style="font-size:11.5px;color:#94a3b8;margin-bottom:8px;">Showing base W1 damage (×0.9 rebalance, scales +5% per world) vs. net damage after your current Resistance upgrade.</div>
        <table class="dbg-table">
          <thead><tr><th>Entity</th><th>Type</th><th>Base HP</th><th>Base Dmg</th><th>After Resist</th><th>Size</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>`;
    } else if (dbgTab === 'mobs') {
      const grid = document.createElement('div');
      grid.className = 'dbg-mob-grid';
      Object.keys(reg).forEach(k => {
        const sp = reg[k];
        const card = document.createElement('div');
        card.className = 'dbg-mob-card';
        const cv = document.createElement('canvas');
        cv.width = 132; cv.height = 112;
        card.appendChild(cv);
        const nm = document.createElement('div');
        nm.className = 'dbg-mob-name'; nm.textContent = sp.title || k;
        const mt = document.createElement('div');
        mt.className = 'dbg-mob-meta'; mt.textContent = `${sp.hp||1} HP · ${sp.dmg||1} dmg · ${sp.w}×${sp.h}`;
        card.appendChild(nm); card.appendChild(mt);
        grid.appendChild(card);
        dbgCanvases.push({ cv, key: k, sp });
      });
      dbgBody.innerHTML = '';
      dbgBody.appendChild(grid);
      const savedCtx = ctx, savedLvl = level;
      const drawGallery = (ts) => {
        if (overlayDebug.classList.contains('hidden') || dbgTab !== 'mobs') return;
        const sec = ts * 0.001;
        const fakeTheme = (savedLvl && savedLvl.theme) || {
          slimeCol: '#22c55e', slimeHi: '#86efac', hopperCol: '#10b981', hopperLeg: '#065f46',
          droneCol: '#6366f1', droneWing: '#a5b4fc', turretCol: '#64748b', chargerCol: '#f97316',
          golemCol: '#475569', golemEye: '#facc15'
        };
        const prevLevel = level;
        level = { theme: fakeTheme };
        for (const item of dbgCanvases) {
          const g = item.cv.getContext('2d');
          g.clearRect(0, 0, item.cv.width, item.cv.height);
          const sp = item.sp;
          const sc = Math.min(1, 78 / Math.max(sp.w, sp.h));
          const fakeE = {
            type: item.key, x: 66 - sp.w / 2, y: sp.flyer ? 56 - sp.h / 2 : 94,
            w: sp.w, h: sp.h, dir: 1, timer: sec, alive: true, vx: 30,
            isFlyer: !!sp.flyer, isBoss: !!sp.isBoss, hp: sp.hp || 10, maxHp: sp.hp || 10,
            hurtTimer: 0, tele: 0, bossPhase: 1, squish: 0, onGround: true, chargeGlow: 0, state: 'patrol'
          };
          g.save();
          g.translate(66, sp.flyer ? 56 : 94); g.scale(sc, sc); g.translate(-66, -(sp.flyer ? 56 : 94));
          try {
            ctx = g;
            drawEnemy(fakeE);
          } catch (_) {}
          g.restore();
        }
        ctx = savedCtx;
        level = prevLevel;
        dbgRaf = requestAnimationFrame(drawGallery);
      };
      dbgRaf = requestAnimationFrame(drawGallery);
    } else if (dbgTab === 'tune') {
      const wrapDiv = document.createElement('div');
      wrapDiv.innerHTML = `<div style="font-size:12px;color:#94a3b8;margin-bottom:10px;">Live-tune what each upgrade gives per level and its maximum level count. Changes apply immediately in-game and in the shop!</div>`;
      const header = document.createElement('div');
      header.className = 'dbg-tune-row';
      header.style.cssText = 'color:#7dd3fc;font-weight:800;border-bottom:1px solid rgba(56,189,248,0.3);';
      header.innerHTML = `<div>Upgrade</div><div>Power / Effect</div><div>Max Levels</div><div>Current Stat</div>`;
      wrapDiv.appendChild(header);

      SHOP_ITEMS.forEach(item => {
        const cfg = tuneCfg[item.key]; if (!cfg) return;
        const row = document.createElement('div');
        row.className = 'dbg-tune-row';
        const stepP = cfg.power < 1 ? 0.05 : cfg.power >= 10 ? 5 : 0.5;
        const curText = item.key === 'damage' ? `${getPlayerDamage()} dmg`
          : item.key === 'speed' ? `${getMoveSpeed()} px/s`
          : item.key === 'health' ? `${(getMaxHP()/2).toFixed(1)}♥`
          : item.key === 'resist' ? `−${Math.min(95, (saveData.upgrades.resistance||0)*cfg.power).toFixed(1)}%`
          : item.key === 'magnet' ? `${getMagnetRadius()} px`
          : item.key === 'shield' ? `${getMaxShield()} shields`
          : item.key === 'regen' ? `${getRegenInterval()}s`
          : `Lv ${item.level()}/${cfg.max}`;
        row.innerHTML = `
          <div><strong>${item.title}</strong><div style="font-size:10px;color:#94a3b8">${cfg.label}</div></div>
          <div class="dbg-ctrl"><button data-act="p-">−</button><span>${Math.round(cfg.power * 100) / 100}</span><button data-act="p+">+</button></div>
          <div class="dbg-ctrl"><button data-act="m-">−</button><span>${cfg.max}</span><button data-act="m+">+</button></div>
          <div style="color:#86efac;font-weight:700">${curText}</div>`;
        row.querySelector('[data-act="p-"]').addEventListener('click', () => { cfg.power = Math.max(0, Math.round((cfg.power - stepP) * 100) / 100); renderDebugTab(); });
        row.querySelector('[data-act="p+"]').addEventListener('click', () => { cfg.power = Math.round((cfg.power + stepP) * 100) / 100; renderDebugTab(); });
        row.querySelector('[data-act="m-"]').addEventListener('click', () => { cfg.max = Math.max(1, cfg.max - 1); renderDebugTab(); });
        row.querySelector('[data-act="m+"]').addEventListener('click', () => { cfg.max = Math.min(30, cfg.max + 1); renderDebugTab(); });
        wrapDiv.appendChild(row);
      });
      dbgBody.innerHTML = '';
      dbgBody.appendChild(wrapDiv);
    }
  }

  document.getElementById('btn-open-debug')?.addEventListener('click', () => { AudioSys.unlock(); openDebug('shop'); });
  document.getElementById('btn-dbg-close')?.addEventListener('click', () => closeDebug());
  document.getElementById('btn-dbg-reset')?.addEventListener('click', () => { tuneCfg = JSON.parse(JSON.stringify(DEFAULT_TUNE)); renderDebugTab(); });
  document.querySelectorAll('.dbg-tab').forEach(btn => btn.addEventListener('click', () => { dbgTab = btn.dataset.tab; renderDebugTab(); }));

  function openShop(returnMode) { shopReturnMode = returnMode; renderShop(); setOverlay('shop'); }

  function setOverlay(mode) {
    overlayTitle.classList.toggle('hidden', mode !== 'title');
    overlayShop.classList.toggle('hidden', mode !== 'shop');
    overlayPause.classList.toggle('hidden', mode !== 'pause');
    overlayComplete.classList.toggle('hidden', mode !== 'complete');
    overlayGameOver.classList.toggle('hidden', mode !== 'gameover');
    updateBossBar();
  }

  function spawnParticles(x, y, count, color, speed = 130, size = 4, gravity = 240) {
    const budget = Math.max(0, 96 - particles.length);
    const n = Math.min(count, budget);
    for (let i = 0; i < n; i++) {
      const ang = Math.random() * Math.PI * 2;
      const sp = (0.3 + Math.random() * 0.7) * speed;
      particles.push({ x, y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - 30, size: size * (0.6 + Math.random() * 0.7), color, life: 0.35 + Math.random() * 0.3, maxLife: 0.65, g: gravity });
    }
  }

  function addPopup(x, y, text, color = '#fde047') {
    popups.push({ x, y, text, color, life: 0.85, maxLife: 0.85 });
  }

  // =========================================================================
  // LEVEL LOADING & COMBAT
  // =========================================================================
  function loadLevel(idx) {
    currentLevelIndex = idx;
    level = LEVEL_DEFS[idx];
    hitstop = 0; shakeMag = 0; levelCoinsCollected = 0; lastBossState.show = false; lastBossState.hp = -1;
    projectiles = []; shockwaves = []; particles = []; popups = []; rings = []; beams = []; liquids = level.liquids || []; hazards = []; delayed = [];
    bossFlashAlpha = 0; bossFlashEl.style.opacity = '0';
    cutscene.active = false; document.body.classList.remove('cutscene-active'); cutsceneCard.classList.remove('show');
    skyGradCache = null;

    platforms = level.platforms.map(p => ({ ...p, baseX: p.x, baseY: p.y, dx: 0, dy: 0, phase: Math.random() * 6, crumbleState: 'solid', crumbleTimer: 0 }));
    springs = level.springs.map(s => ({ ...s, w: 46, h: 16, compress: 0 }));
    spikes = level.spikes.map(s => ({ ...s, h: 20 }));
    saws = level.saws.map(s => ({ ...s, baseX: s.x, phase: Math.random() * 6, angle: 0 }));
    flames = level.flames.map(f => ({ ...f, timer: f.offset, state: 'idle', h: 0 }));
    droppers = level.droppers.map(d => ({ ...d, baseY: d.y, state: 'idle', vy: 0, timer: 0 }));
    checkpoints = level.checkpoints.map(c => ({ ...c, active: false, wave: 0 }));
    puzzles = (level.puzzles || []).map(pz => ({ ...pz, solved: false, pulse: Math.random() * 6 }));
    props = (level.props || []).map(pr => ({ ...pr, phase: Math.random() * 6.28 }));
    hearts = level.hearts.map(h => ({ ...h, collected: false, bob: Math.random() * 6 }));
    coins = level.coins.map(c => ({ ...c, collected: false, phase: Math.random() * 6 }));

    enemies = level.enemies.map(e => {
      const spec = SkywardEngine.enemyRegistry[e.type] || { w: 34, h: 28, hp: 1, speed: 50, gold: 2 };
      return {
        ...e,
        alive: true,
        w: spec.w, h: spec.h,
        isBoss: !!e.isBoss || !!spec.isBoss,
        isFlyer: !!spec.flyer,
        goldDrop: (spec.gold || 2) + (e.goldBonus || 0),
        elite: !!e.elite,
        speedMult: e.speedMult || 1,
        maxHp: e.hp || spec.hp, hp: e.hp || spec.hp,
        baseY: e.y,
        patrolSpeed: (spec.speed || 0) * (e.speedMult || 1),
        vx: (spec.speed || 0) * (e.speedMult || 1), vy: 0,
        dir: e.dir || 1,
        timer: Math.random() * 1.2,
        state: 'patrol', stateTimer: 0.9 + Math.random() * 0.9,
        attackCooldown: 1.8,
        onGround: true, squish: 0, chargeGlow: 0, alertTimer: 0, hurtTimer: 0, stunTimer: 0, bossPhase: 1, phaseRoarTimer: 0, canJump: !!spec.canJump, aboveTimer: 0, quipTimer: 2.6, retreatTimer: 0
      };
    });

    respawnPoint = { x: level.spawn.x, y: level.spawn.y };
    player = {
      x: level.spawn.x, y: level.spawn.y, w: 28, h: 38,
      vx: 0, vy: 0, facing: 1, hp: getMaxHP(), shield: getMaxShield(), regenTimer: 0, unhitTimer: 0,
      onGround: false, coyoteTimer: 0, jumpsLeft: 2,
      dashTimer: 0, dashCooldown: 0, invuln: 0, wind: saveData.upgrades.wind || 0, kills: 0,
      animTime: 0, squashX: 1, squashY: 1, afterimages: [], ridingPlat: null
    };

    ambients = Array.from({ length: 28 }, () => ({
      x: Math.random() * level.worldW, y: Math.random() * level.worldH,
      r: 1.5 + Math.random() * 2.2, vx: -8 + Math.random() * 16,
      vy: level.theme.particleMode === 'ember' ? -18 - Math.random() * 24 : (level.theme.particleMode === 'star' ? 0 : 10 + Math.random() * 14),
      phase: Math.random() * 6
    }));
    starsBg = Array.from({ length: 65 }, () => ({ x: Math.random(), y: Math.random() * 0.68, r: 1 + Math.random() * 1.4, phase: Math.random() * 6 }));
    clouds = Array.from({ length: 9 }, () => ({ x: Math.random() * level.worldW, y: 48 + Math.random() * 165, scale: 0.72 + Math.random() * 0.65, speed: 5 + Math.random() * 9 }));

    cam.x = Math.max(0, player.x - viewW * 0.3);
    cam.y = Math.max(0, Math.min(level.worldH - viewH, player.y - viewH * 0.55));
    updateHUD(true);
  }

  function startGame(idx) {
    AudioSys.unlock(); clearInputs(); loadLevel(idx);
    gameMode = 'playing'; setOverlay('none');
    const boss = enemies.find(e => e.isBoss && e.alive);
    if (level.isBossLevel && boss) startBossCutscene('intro', boss);
    else showBanner(`Level ${idx + 1}: ${level.name}`, 2.2);
  }

  function respawnAtCheckpoint() {
    player.x = respawnPoint.x; player.y = respawnPoint.y;
    player.vx = 0; player.vy = 0; player.jumpsLeft = 1 + (saveData.upgrades.skystep || 0);
    player.dashTimer = 0; player.invuln = 1.4; player.ridingPlat = null;
    projectiles = []; shockwaves = [];
    spawnParticles(player.x + player.w / 2, player.y + player.h / 2, 12, '#7dd3fc', 150, 4, 120);
  }

  function damagePlayer(amount = 1, knockX = 0) {
    if (player.invuln > 0 || gameMode !== 'playing') return;
    player.unhitTimer = 0; player.regenTimer = 0;
    if ((player.shield || 0) > 0) {
      player.shield--;
      player.invuln = 1.25; player.dashTimer = 0;
      player.vx = knockX !== 0 ? knockX : -player.facing * 180; player.vy = -240;
      shakeMag = 5; AudioSys.shieldBreak();
      spawnParticles(player.x + player.w / 2, player.y + player.h / 2, 16, '#7dd3fc', 190, 4.5, 90);
      addPopup(player.x + player.w / 2, player.y - 10, player.shield > 0 ? `SHIELD ${player.shield}/${getMaxShield()}` : 'SHIELD BROKEN!', '#7dd3fc');
      updateHUD(); return;
    }
    const res = saveData.upgrades.resistance || 0; const resFrac = Math.min(0.95, res * (T('resist').power / 100)); amount = res > 0 ? Math.max(1, Math.round(amount * (1 - resFrac) * 2) / 2) : Math.max(1, amount);
    if (player.hp - amount <= 0 && (player.wind || 0) > 0) { player.wind--; player.hp = 4; player.invuln = 2.2; player.vy = -260; shakeMag = 8; AudioSys.heal(); addPopup(player.x + player.w / 2, player.y - 14, 'SECOND WIND!', '#86efac'); spawnParticles(player.x + player.w / 2, player.y + player.h / 2, 24, '#86efac', 200, 4, 80); updateHUD(); return; }
    player.hp = Math.max(0, player.hp - amount);
    player.invuln = 1.3 + 0.25 * (saveData.upgrades.cloak || 0); player.dashTimer = 0;
    player.vx = knockX !== 0 ? knockX : -player.facing * 190; player.vy = -270;
    shakeMag = 7; hitstop = 0.05; AudioSys.hurt();
    spawnParticles(player.x + player.w / 2, player.y + player.h / 2, 12, '#f87171', 170, 4, 240);
    if (player.hp <= 0) {
      const fee = 8 + Math.floor(currentLevelIndex / 5) * 2;
      const goMsg = document.getElementById('gameover-msg');
      let msg = '';
      if (saveData.gold >= fee) {
        saveData.gold -= fee;
        msg = `Healer refilled all hearts (−${fee} coins).`;
      } else if (saveData.gold > 0) {
        const paid = saveData.gold;
        saveData.gold = 0;
        msg = `Seller discount! Took your last ${paid} coins & refilled all hearts.`;
      } else {
        msg = 'Healer refilled all hearts on credit (0 coins left).';
      }
      player.hp = getMaxHP();
      player.shield = getMaxShield();
      if (goMsg) goMsg.textContent = msg;
      clearInputs(); gameMode = 'gameover'; persistSave(); AudioSys.gameOver(); updateHUD(true); setOverlay('gameover');
    }
    updateHUD();
  }

  function hitEnemy(e, dmg, fromDash = false) {
    if (e.hurtTimer > 0) return;
    if (Math.random() < 0.08 * (saveData.upgrades.crit || 0)) { dmg *= 2; addPopup(e.x + e.w / 2, (e.isFlyer ? e.y : e.y - e.h) - 30, 'CRIT!', '#fb923c'); }
    e.hp -= dmg; e.hurtTimer = 0.28; e.stunTimer = e.type === 'boss_knight' ? 0.15 : 0.8; e.chargeGlow = 0; e.alertTimer = 0;
    const kDir = (e.x + e.w / 2) >= (player.x + player.w / 2) ? 1 : -1;
    e.vx = kDir * (fromDash ? (e.isBoss ? 140 : 240) : (e.isBoss ? 100 : 165));
    e.vy = e.isBoss ? -120 : -175;
    e.onGround = false;
    if (e.state === 'windup' || e.state === 'charge' || e.state === 'slam') { e.state = 'patrol'; e.stateTimer = 0.8; }

    const eyTop = e.isFlyer ? e.y : e.y - e.h;
    const cxE = e.x + e.w / 2, cyE = eyTop + e.h / 2;
    if (e.hp <= 0) {
      e.alive = false;
      e.goldDrop = Math.round(e.goldDrop * (1 + 0.2 * (saveData.upgrades.rush || 0)));
      const vl = saveData.upgrades.vamp || 0; if (vl) { player.kills = (player.kills || 0) + 1; if (player.kills >= [0, 8, 5, 3][vl]) { player.kills = 0; player.hp = Math.min(getMaxHP(), player.hp + 1); addPopup(player.x + player.w / 2, player.y - 14, '+½ HEART', '#fca5a5'); } }
      saveData.gold += e.goldDrop; persistSave();
      hitstop = e.isBoss ? 0.14 : 0.045; shakeMag = e.isBoss ? 14 : 5;
      if (e.isBoss) {
        enemies.forEach(m => { if (m.minion) m.alive = false; });
        spawnParticles(cxE, cyE, 36, '#fde047', 280, 6, 200);
        spawnRing(cxE, cyE, 190, '#fde047', 7, 0.75);
        spawnBeam(cxE, '#fef08a', 96, 0.65);
        addPopup(cxE, eyTop - 18, `BOSS DEFEATED! +${e.goldDrop}`, '#fde047');
        startBossCutscene('defeat', e);
      } else {
        AudioSys.enemyDefeat();
        spawnParticles(cxE, cyE, 12, '#fde047', 165, 4, 220);
        addPopup(cxE, eyTop - 8, `+${e.goldDrop}`, '#fde047');
      }
    } else {
      hitstop = 0.03; shakeMag = 3; AudioSys.enemyHit();
      spawnParticles(cxE, cyE, 7, '#fef08a', 130, 3.5, 180);
      addPopup(cxE, eyTop - 8, `-${dmg}`, '#fca5a5');
      if (e.isBoss) {
        const newPhase = getBossPhase(e);
        if (newPhase > (e.bossPhase || 1)) {
          e.bossPhase = newPhase;
          e.phaseRoarTimer = 0.7;
          e.hurtTimer = 0.65;
          e.stunTimer = 0;
          e.attackCooldown = 0.75;
          const accent = newPhase === 3 ? '#fde047' : (SkywardEngine.enemyRegistry[e.type]?.accent || '#fb923c');
          AudioSys.bossRoar();
          triggerBossFlash(accent, newPhase === 3 ? 0.52 : 0.36);
          spawnRing(cxE, cyE, 165, accent, 6, 0.6);
          spawnBeam(cxE, accent, 72, 0.55);
          spawnParticles(cxE, cyE, 26, accent, 240, 5, 100);
          shakeMag = newPhase === 3 ? 13 : 9;
          addPopup(cxE, eyTop - 22, newPhase >= 4 ? 'PHASE 4! INFERNO!' : newPhase === 3 ? 'PHASE 3! FURY!' : 'PHASE 2! ENRAGED!', accent);
          showBanner(newPhase >= 4 ? `${SkywardEngine.enemyRegistry[e.type]?.title} unleashes INFERNO!` : newPhase === 3 ? `${SkywardEngine.enemyRegistry[e.type]?.title} enters FURY!` : `${SkywardEngine.enemyRegistry[e.type]?.title} is ENRAGED!`, 1.7);
        }
      }
    }
    updateHUD();
  }

  function completeLevel() {
    clearInputs(); gameMode = 'complete'; AudioSys.levelClear();
    spawnParticles(level.goal.x + 26, level.goal.y + 36, 28, '#fde047', 210, 5, 180);
    const total = coins.length, ratio = total > 0 ? levelCoinsCollected / total : 1;
    let earnedStars = 1;
    if (ratio >= 0.5) earnedStars = 2;
    if (ratio >= 0.85 && player.hp >= Math.max(6, getMaxHP() - 4)) earnedStars = 3;
    const reward = (level.isBossLevel ? 20 : 8) + earnedStars * 4;
    saveData.gold += reward;
    if (earnedStars > (saveData.stars[currentLevelIndex] || 0)) saveData.stars[currentLevelIndex] = earnedStars;
    persistSave();

    const isLast = currentLevelIndex >= TOTAL_LEVELS - 1;
    document.getElementById('complete-badge').textContent = isLast ? `All ${SkywardEngine.worlds.length} Bosses Defeated!` : `Level ${currentLevelIndex + 1} Cleared`;
    document.getElementById('complete-title').textContent = level.name;
    document.getElementById('complete-stars').textContent = '★'.repeat(earnedStars) + '☆'.repeat(3 - earnedStars);
    document.getElementById('stat-coins').textContent = `${levelCoinsCollected}/${total}`;
    document.getElementById('stat-reward').textContent = `+${reward}`;
    document.getElementById('stat-hp').textContent = `${player.hp / 2}/${getMaxHP() / 2}`;
    document.getElementById('btn-next-level').textContent = isLast ? 'Play Again' : `Next: Level ${currentLevelIndex + 2}`;
    updateHUD(true); setOverlay('complete');
  }

  function overlap(ax, ay, aw, ah, bx, by, bw, bh) { return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by; }

  // =========================================================================
  // UPDATE LOOP
  // =========================================================================
  function update(dt) {
    if (bannerTimer > 0) { bannerTimer -= dt; if (bannerTimer <= 0) levelBanner.classList.remove('show'); }
    for (const c of clouds) { c.x -= c.speed * dt; if (c.x < -160) c.x = level.worldW + 120; }
    for (const a of ambients) {
      a.phase += dt * 1.4; a.x += (a.vx + Math.sin(a.phase) * 10) * dt; a.y += a.vy * dt;
      if (a.y < -20) a.y = level.worldH + 20; if (a.y > level.worldH + 20) a.y = -20;
      if (a.x < -20) a.x = level.worldW + 20; if (a.x > level.worldW + 20) a.x = -20;
    }

    if (gameMode === 'title' || gameMode === 'shop') {
      const panX = (Math.sin(performance.now() * 0.0002) * 0.5 + 0.5) * Math.max(0, Math.min(580, level.worldW - viewW));
      cam.x += (panX - cam.x) * Math.min(1, dt * 2.0);
      cam.y = Math.max(0, Math.min(level.worldH - viewH, 510 - viewH * 0.65));
      return;
    }
    if (bossFlashAlpha > 0) {
      bossFlashAlpha = Math.max(0, bossFlashAlpha - dt * 1.9);
      bossFlashEl.style.opacity = bossFlashAlpha.toFixed(2);
    }
    for (let i = rings.length - 1; i >= 0; i--) {
      const rg = rings[i]; rg.life -= dt;
      rg.r = rg.maxR * (1 - Math.max(0, rg.life / rg.maxLife));
      if (rg.life <= 0) rings.splice(i, 1);
    }
    for (let i = beams.length - 1; i >= 0; i--) {
      const bm = beams[i]; bm.life -= dt;
      if (bm.hurt && gameMode === 'playing' && bm.maxLife - bm.life >= bm.arm && Math.abs(player.x + player.w / 2 - bm.x) < bm.width * 0.4) damagePlayer(D(4), (player.x + player.w / 2 < bm.x ? -1 : 1) * 200);
      if (bm.life <= 0) beams.splice(i, 1);
    }
    if (gameMode !== 'playing') return;

    if (shakeMag > 0.2) { shakeX = (Math.random() * 2 - 1) * shakeMag; shakeY = (Math.random() * 2 - 1) * shakeMag; shakeMag *= Math.pow(0.002, dt); }
    else { shakeMag = 0; shakeX = 0; shakeY = 0; }

    // Cinematic boss intro/defeat cutscene
    if (cutscene.active) {
      cutscene.timer += dt;
      const b = cutscene.boss;
      if (b) {
        const bx = b.x + b.w / 2;
        const by = b.isFlyer ? b.y + b.h / 2 : b.y - b.h / 2;
        if (cutscene.kind === 'intro') {
          if (cutscene.timer > 0.65 && cutscene.fxStep === 0) {
            cutscene.fxStep = 1;
            const acc = SkywardEngine.enemyRegistry[b.type]?.accent || '#ef4444';
            spawnRing(bx, by, 150, acc, 5, 0.55);
            spawnParticles(bx, by, 20, acc, 200, 4.5, 90);
            shakeMag = 7;
          }
          if (cutscene.timer > 1.45 && cutscene.fxStep === 1) {
            cutscene.fxStep = 2;
            AudioSys.bossRoar();
            triggerBossFlash('#ffffff', 0.25);
            spawnRing(bx, by, 190, '#fde047', 5, 0.6);
            shakeMag = 8;
          }
          const focusPlayer = cutscene.timer > 2.25;
          const fx = focusPlayer ? player.x + player.w / 2 : bx;
          const fy = focusPlayer ? player.y + player.h / 2 : by;
          const tx = Math.max(0, Math.min(Math.max(0, level.worldW - viewW), fx - viewW * 0.5));
          const ty = Math.max(0, Math.min(Math.max(0, level.worldH - viewH), fy - viewH * 0.52));
          cam.x += (tx - cam.x) * Math.min(1, dt * 4.8);
          cam.y += (ty - cam.y) * Math.min(1, dt * 4.5);
        } else {
          cutscene.burstTimer -= dt;
          if (cutscene.burstTimer <= 0) {
            cutscene.burstTimer = 0.22;
            const ox = (Math.random() - 0.5) * 90, oy = (Math.random() - 0.5) * 70;
            spawnParticles(bx + ox, by + oy, 14, Math.random() < 0.5 ? '#fde047' : '#f97316', 210, 5, 160);
            spawnRing(bx + ox, by + oy, 95, '#fef08a', 4, 0.4);
            shakeMag = 8;
          }
        }
      }
      for (let i = particles.length - 1; i >= 0; i--) { const pt = particles[i]; pt.life -= dt; if (pt.life <= 0) { particles.splice(i, 1); continue; } pt.vy += pt.g * dt; pt.x += pt.vx * dt; pt.y += pt.vy * dt; }
      for (let i = popups.length - 1; i >= 0; i--) { const pp = popups[i]; pp.life -= dt; pp.y -= 34 * dt; if (pp.life <= 0) popups.splice(i, 1); }
      if (cutscene.timer >= cutscene.duration) endCutscene();
      return;
    }

    if (hitstop > 0) { hitstop -= dt; return; }

    for (const p of platforms) {
      const oldX = p.x, oldY = p.y;
      if (p.type === 'moving') {
        p.phase += dt * (p.speed || 0.95);
        if (p.vx) p.x = p.baseX + Math.sin(p.phase) * p.rangeX;
        if (p.vy) p.y = p.baseY + Math.sin(p.phase) * p.rangeY;
      } else if (p.type === 'crumble') {
        if (p.crumbleState === 'shake') {
          p.crumbleTimer -= dt;
          if (p.crumbleTimer <= 0) { p.crumbleState = 'gone'; p.crumbleTimer = 2.9; spawnParticles(p.x + p.w / 2, p.y + p.h / 2, 10, level.theme.platBody, 110, 4.5, 320); }
        } else if (p.crumbleState === 'gone') {
          p.crumbleTimer -= dt; if (p.crumbleTimer <= 0) p.crumbleState = 'solid';
        }
      }
      p.dx = p.x - oldX; p.dy = p.y - oldY;
    }

    // Player movement
    player.animTime += dt;
    if (player.invuln > 0) player.invuln -= dt;
    if (player.dashCooldown > 0) player.dashCooldown -= dt;
    const regenInt = getRegenInterval();
    if (regenInt > 0 && player.hp < getMaxHP()) {
      player.regenTimer += dt;
      if (player.regenTimer >= regenInt) {
        player.regenTimer = 0; player.hp = Math.min(getMaxHP(), player.hp + 1);
        AudioSys.heal(); spawnParticles(player.x + player.w / 2, player.y + player.h / 2, 10, '#4ade80', 110, 3.5, -60);
        addPopup(player.x + player.w / 2, player.y - 12, '+1 HP', '#4ade80'); updateHUD();
      }
    } else { player.regenTimer = 0; }
    if (player.ridingPlat && player.ridingPlat.crumbleState !== 'gone') { player.x += player.ridingPlat.dx; player.y += player.ridingPlat.dy; }
    player.ridingPlat = null;

    if (keys.jumpPressed) { jumpBufferTimer = JUMP_BUFFER; keys.jumpPressed = false; }
    else if (jumpBufferTimer > 0) jumpBufferTimer -= dt;

    if (keys.dashPressed) {
      keys.dashPressed = false;
      if (player.dashCooldown <= 0 && player.dashTimer <= 0) {
        player.dashTimer = DASH_DURATION; player.dashCooldown = DASH_COOLDOWN * (1 - 0.12 * (saveData.upgrades.quick || 0));
        player.vx = player.facing * DASH_SPEED; player.vy = 0;
        player.squashX = 1.28; player.squashY = 0.76;
        AudioSys.dash(); spawnParticles(player.x + player.w / 2, player.y + player.h / 2, 8, '#7dd3fc', 130, 3.5, 40);
      }
    }

    const moveSpeed = getMoveSpeed();
    if (player.dashTimer > 0) {
      player.dashTimer -= dt; player.afterimages.push({ x: player.x, y: player.y, life: 0.18 }); player.vy = 0;
    } else {
      const moveDir = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
      const accel = player.onGround ? ACCEL_GROUND : ACCEL_AIR;
      const fric = player.onGround ? FRICTION_GROUND : FRICTION_AIR;
      if (moveDir !== 0) {
        player.facing = moveDir; player.vx += moveDir * accel * dt;
        if (Math.abs(player.vx) > moveSpeed) player.vx += (moveDir * moveSpeed - player.vx) * Math.min(1, dt * 12);
      } else {
        if (Math.abs(player.vx) <= fric * dt) player.vx = 0; else player.vx -= Math.sign(player.vx) * fric * dt;
      }
      player.vy += GRAVITY * dt;
      if (!keys.jumpHeld && player.vy < -190) player.vy += GRAVITY * 0.85 * dt;
      if (player.vy > MAX_FALL) player.vy = MAX_FALL;
    }

    if (dropThroughTimer > 0) dropThroughTimer -= dt;
    if (keys.downHeld && player.onGround && player.ridingPlat && player.ridingPlat.type === 'bridge') {
      dropThroughTimer = 0.28; player.onGround = false; player.ridingPlat = null; player.y += 6; player.vy = 110;
    }
    if (player.onGround) { player.coyoteTimer = COYOTE_TIME; player.jumpsLeft = 1 + (saveData.upgrades.skystep || 0); }
    else if (player.coyoteTimer > 0) player.coyoteTimer -= dt;

    if (jumpBufferTimer > 0) {
      if (player.coyoteTimer > 0) {
        player.vy = JUMP_VEL; player.onGround = false; player.coyoteTimer = 0; player.jumpsLeft = 1 + (saveData.upgrades.skystep || 0); player.dashTimer = 0; jumpBufferTimer = 0;
        player.squashX = 0.8; player.squashY = 1.22; AudioSys.jump();
      } else if (player.jumpsLeft > 0) {
        player.vy = DJUMP_VEL; player.jumpsLeft--; player.dashTimer = 0; jumpBufferTimer = 0;
        player.squashX = 0.78; player.squashY = 1.25; AudioSys.doubleJump();
      }
    }

    player.x += player.vx * dt;
    if (player.x < 0) { player.x = 0; player.vx = 0; }
    if (player.x + player.w > level.worldW) { player.x = level.worldW - player.w; player.vx = 0; }
    for (const p of platforms) {
      if (p.crumbleState === 'gone' || p.type === 'bridge') continue;
      if (overlap(player.x, player.y, player.w, player.h, p.x, p.y, p.w, p.h)) {
        if (player.vx > 0) { player.x = p.x - player.w; player.vx = 0; } else if (player.vx < 0) { player.x = p.x + p.w; player.vx = 0; }
      }
    }

    const wasOnGround = player.onGround, prevBottom = player.y + player.h;
    player.y += player.vy * dt; player.onGround = false;
    for (const p of platforms) {
      if (p.crumbleState === 'gone') continue;
      if (p.type === 'bridge') {
        if (dropThroughTimer <= 0 && !keys.downHeld && player.vy >= 0 && prevBottom <= p.y + 18 && overlap(player.x, player.y, player.w, player.h, p.x, p.y, p.w, p.h)) {
          player.y = p.y - player.h; player.vy = 0; player.onGround = true; player.ridingPlat = p;
        }
      } else if (overlap(player.x, player.y, player.w, player.h, p.x, p.y, p.w, p.h)) {
        if (player.vy >= 0 && prevBottom <= p.y + Math.max(18, player.vy * dt + 8)) {
          player.y = p.y - player.h; player.vy = 0; player.onGround = true; player.ridingPlat = p;
          if (p.type === 'crumble' && p.crumbleState === 'solid') { p.crumbleState = 'shake'; p.crumbleTimer = 0.85; AudioSys.crumble(); }
        } else if (player.vy < 0) { player.y = p.y + p.h; player.vy = 0; }
      }
    }

    if (player.onGround && !wasOnGround) { player.squashX = 1.22; player.squashY = 0.8; spawnParticles(player.x + player.w / 2, player.y + player.h, 6, '#d6d3d1', 90, 3, -30); }
    if (player.onGround && Math.abs(player.vx) > 170 && Math.random() < 0.2) spawnParticles(player.x + player.w / 2 - player.facing * 8, player.y + player.h, 1, '#d6d3d1', 40, 3, -40);
    player.squashX += (1 - player.squashX) * Math.min(1, dt * 12);
    player.squashY += (1 - player.squashY) * Math.min(1, dt * 12);
    for (let i = player.afterimages.length - 1; i >= 0; i--) { player.afterimages[i].life -= dt; if (player.afterimages[i].life <= 0) player.afterimages.splice(i, 1); }

    if (player.y > level.worldH + 70) { if (player.invuln <= 0) damagePlayer(D(3), 0); if (gameMode === 'playing') respawnAtCheckpoint(); }

    const pCx = player.x + player.w / 2, pCy = player.y + player.h / 2;

    for (const s of springs) {
      if (s.compress > 0) s.compress = Math.max(0, s.compress - dt * 5);
      if (player.vy >= 0 && overlap(player.x, player.y, player.w, player.h, s.x - s.w / 2, s.y - s.h - 4, s.w, s.h + 4)) {
        player.vy = SPRING_VEL; player.onGround = false; player.jumpsLeft = 1; player.squashX = 0.74; player.squashY = 1.3; s.compress = 1; AudioSys.spring();
      }
    }
    for (const sp of spikes) {
      if (overlap(player.x + 4, player.y + 4, player.w - 8, player.h - 4, sp.x + 4, sp.y - sp.h + 6, sp.w - 8, sp.h - 6)) damagePlayer(D(2), (pCx < sp.x + sp.w / 2 ? -1 : 1) * 190);
    }
    for (const sw of saws) {
      sw.phase += dt * sw.speed; sw.angle += dt * 7; sw.x = sw.baseX + Math.sin(sw.phase) * sw.rangeX;
      if (Math.hypot(pCx - sw.x, pCy - sw.y) < sw.r + 12) damagePlayer(D(3), (pCx < sw.x ? -1 : 1) * 220);
    }
    for (const f of flames) {
      f.timer = (f.timer + dt) % f.period; const ratio = f.timer / f.period;
      if (ratio < 0.52) { f.state = 'idle'; f.h = 0; }
      else if (ratio < 0.72) { f.state = 'warn'; f.h = 12; }
      else {
        if (f.state !== 'erupt' && Math.abs(player.x - f.x) < 420) AudioSys.flame();
        f.state = 'erupt'; f.h = 84;
        if (overlap(player.x + 4, player.y + 4, player.w - 8, player.h - 4, f.x - 12, f.y - f.h, 24, f.h)) damagePlayer(D(2), (pCx < f.x ? -1 : 1) * 200);
      }
    }
    for (const d of droppers) {
      if (d.state === 'idle' && Math.abs(pCx - d.x) < 52 && pCy > d.y && pCy < d.floorY + 40) { d.state = 'shake'; d.timer = 0.45; AudioSys.dropper(); }
      else if (d.state === 'shake') { d.timer -= dt; if (d.timer <= 0) { d.state = 'fall'; d.vy = 140; } }
      else if (d.state === 'fall') {
        d.vy += 880 * dt; d.y += d.vy * dt;
        if (overlap(player.x + 3, player.y + 3, player.w - 6, player.h - 4, d.x - 12, d.y, 24, 34)) { damagePlayer(D(3), (pCx < d.x ? -1 : 1) * 180); d.state = 'respawn'; d.timer = 3.0; }
        else if (d.y + 30 >= d.floorY) { spawnParticles(d.x, d.floorY, 8, '#bae6fd', 120, 3.5, 220); d.state = 'respawn'; d.timer = 3.0; }
      } else if (d.state === 'respawn') { d.timer -= dt; if (d.timer <= 0) { d.y = d.baseY; d.vy = 0; d.state = 'idle'; } }
    }
    for (const pz of puzzles) {
      pz.pulse += dt * 4.5;
      if (!pz.solved && overlap(player.x, player.y, player.w, player.h, pz.switchX - 18, pz.switchY - 18, 36, 36)) {
        pz.solved = true;
        AudioSys.checkpoint(); shakeMag = 5;
        spawnParticles(pz.switchX, pz.switchY, 16, pz.color, 170, 4.5, 90);
        spawnRing(pz.switchX, pz.switchY, 90, pz.color, 4, 0.45);
        spawnParticles(pz.gateX + 10, pz.gateY + pz.gateH / 2, 18, pz.color, 160, 4.5, 110);
        addPopup(pz.switchX, pz.switchY - 22, 'GATE OPEN!', pz.color);
      }
      if (!pz.solved && overlap(player.x, player.y, player.w, player.h, pz.gateX, pz.gateY, 20, pz.gateH)) {
        if (player.x + player.w / 2 < pz.gateX + 10) { player.x = pz.gateX - player.w; if (player.vx > 0) player.vx = 0; }
        else { player.x = pz.gateX + 20; if (player.vx < 0) player.vx = 0; }
      }
    }
    for (const cp of checkpoints) {
      cp.wave += dt * 3.2;
      if (!cp.active && overlap(player.x, player.y, player.w, player.h, cp.x - 16, cp.y - 68, 32, 68)) {
        cp.active = true; respawnPoint = { x: cp.x - player.w / 2, y: cp.y - player.h - 8 }; AudioSys.checkpoint(); addPopup(cp.x, cp.y - 72, 'CHECKPOINT', '#4ade80');
      }
    }
    for (const h of hearts) {
      if (h.collected) continue; h.bob += dt * 3; const hy = h.y + Math.sin(h.bob) * 5;
      if (overlap(player.x, player.y, player.w, player.h, h.x - 12, hy - 12, 24, 24)) {
        h.collected = true; if (player.hp < getMaxHP()) { player.hp = Math.min(getMaxHP(), player.hp + 2); addPopup(h.x, hy - 14, '+1 HEART', '#fca5a5'); } AudioSys.heal();
      }
    }

    // EXACT +1 GOLD PER COIN (magnet pulls faster & farther without changing value)
    const magR = getMagnetRadius();
    for (const c of coins) {
      if (c.collected) continue; c.phase += dt * 3.2;
      if (magR > 0) {
        const dx = pCx - c.x, dy = pCy - c.y, dist = Math.hypot(dx, dy);
        if (dist < magR + 28 && dist > 1) { c.x += (dx / dist) * 310 * dt; c.y += (dy / dist) * 310 * dt; }
      }
      if (overlap(player.x, player.y, player.w, player.h, c.x - 13, c.y - 13, 26, 26)) {
        c.collected = true; levelCoinsCollected++; saveData.gold += 1 + (saveData.upgrades.rush || 0); AudioSys.coin();
        spawnParticles(c.x, c.y, 5, '#fde047', 100, 3, 60);
      }
    }

    // Enemies & Boss AI
    for (const e of enemies) {
      if (!e.alive) continue;
      e.timer += dt;
      if (e.squish > 0) e.squish = Math.max(0, e.squish - dt * 4);
      if (e.alertTimer > 0) e.alertTimer -= dt;
      if (e.hurtTimer > 0) e.hurtTimer -= dt;

      const eyTopVoid = e.isFlyer ? e.y : e.y - e.h;
      if (eyTopVoid > level.worldH + 60) {
        e.alive = false; saveData.gold += e.goldDrop; persistSave(); AudioSys.enemyDefeat(); updateHUD(); continue;
      }

      if (e.stunTimer > 0) {
        e.stunTimer -= dt; e.x += e.vx * dt; e.vx *= Math.pow(0.06, dt);
        const prevBotE = e.isFlyer ? e.y + e.h : e.y;
        e.vy += 1080 * dt; e.y += e.vy * dt; e.onGround = false;
        for (const p of platforms) {
          if (p.crumbleState === 'gone') continue;
          const eBot = e.isFlyer ? e.y + e.h : e.y;
          if (e.vy >= 0 && prevBotE <= p.y + 22 && e.x + e.w > p.x && e.x < p.x + p.w && eBot >= p.y && eBot <= p.y + p.h + 14) {
            e.y = e.isFlyer ? p.y - e.h : p.y; e.vy = 0; e.onGround = true; e.baseY = e.y;
            if (!e.isFlyer) { e.minX = p.x + 8; e.maxX = p.x + p.w - 8; }
            break;
          }
        }
        if (e.stunTimer <= 0) e.vx = e.dir * (e.patrolSpeed || 0);
        const eyTopS = e.isFlyer ? e.y : e.y - e.h;
        if (overlap(player.x, player.y, player.w, player.h, e.x, eyTopS, e.w, e.h)) {
          const stompS = player.vy > 0 && (player.y + player.h - player.vy * dt <= eyTopS + e.h * 0.65);
          const dashS = player.dashTimer > 0;
          if (stompS || dashS) { hitEnemy(e, getPlayerDamage(), dashS); if (stompS) { player.vy = keys.jumpHeld ? -515 : -390; player.jumpsLeft = 1; } }
        }
        continue;
      }

      if (!e.isFlyer && e.type !== 'hopper' && e.type !== 'boss_slime' && e.type !== 'boss_frost' && e.type !== 'boss_knight' && !e.onGround) {
        const prevBotG = e.y; e.vy += 1080 * dt; e.y += e.vy * dt;
        for (const p of platforms) {
          if (p.crumbleState === 'gone') continue;
          if (e.vy >= 0 && prevBotG <= p.y + 20 && e.x + e.w > p.x && e.x < p.x + p.w && e.y >= p.y && e.y <= p.y + p.h + 14) {
            e.y = p.y; e.vy = 0; e.onGround = true; e.baseY = e.y; e.minX = p.x + 8; e.maxX = p.x + p.w - 8; break;
          }
        }
        continue;
      }

      const distX = pCx - (e.x + e.w / 2);
      const distY = Math.abs(pCy - (e.isFlyer ? e.y + e.h / 2 : e.y - e.h / 2));

      if (e.type === 'slime') {
        e.x += e.dir * 54 * (e.speedMult || 1) * (Math.abs(distX) < 170 && distY < 90 ? 1.35 : 1) * dt;
        if (e.x < e.minX) { e.x = e.minX; e.dir = 1; } if (e.x + e.w > e.maxX) { e.x = e.maxX - e.w; e.dir = -1; }
      } else if (e.type === 'hopper') {
        const playerAboveH = pCy < e.y - 52 && Math.abs(distX) < 220;
        if (e.onGround) {
          e.stateTimer -= dt; if (e.stateTimer <= 0.25) e.squish = 0.25;
          if (e.stateTimer <= 0 || playerAboveH) {
            e.onGround = false; const chase = Math.abs(distX) < 300;
            e.dir = chase ? (distX < 0 ? -1 : 1) : e.dir;
            e.vy = playerAboveH ? -410 : (chase ? -275 : -240); e.vx = e.dir * (chase ? 120 : 80) * (e.speedMult || 1); e.stateTimer = Math.max(0.75, 1.2 / (e.speedMult || 1)) + Math.random() * 0.35; e.squish = 0;
          }
        } else {
          e.vy += 980 * dt; e.x += e.vx * dt; e.y += e.vy * dt;
          if (e.x < e.minX) { e.x = e.minX; e.dir = 1; e.vx = Math.abs(e.vx); }
          if (e.x + e.w > e.maxX) { e.x = e.maxX - e.w; e.dir = -1; e.vx = -Math.abs(e.vx); }
          if (e.y >= e.baseY) { e.y = e.baseY; e.vy = 0; e.vx = 0; e.onGround = true; e.squish = 0.3; }
        }
      } else if (e.type === 'drone') {
        e.x += e.vx * dt;
        if (e.x < e.minX) { e.x = e.minX; e.vx = Math.abs(e.vx); e.dir = 1; }
        if (e.x + e.w > e.maxX) { e.x = e.maxX - e.w; e.vx = -Math.abs(e.vx); e.dir = -1; }
        let targetY = e.baseY + Math.sin(e.timer * (e.speed || 1.5)) * (e.ampY || 32);
        if (Math.abs(distX) < 150 && pCy > e.y) targetY += 38;
        e.y += (targetY - e.y) * Math.min(1, dt * 4);
      } else if (e.type === 'wisp') {
        if (Math.hypot(distX, pCy - (e.y + e.h / 2)) < 260) {
          e.dir = distX < 0 ? -1 : 1; e.x += Math.sign(distX) * 68 * (e.speedMult || 1) * dt; e.y += Math.sign(pCy - (e.y + e.h / 2)) * 52 * (e.speedMult || 1) * dt; e.alertTimer = 0.25;
        } else {
          e.x += e.dir * 45 * dt; if (e.x < e.minX) { e.x = e.minX; e.dir = 1; } if (e.x + e.w > e.maxX) { e.x = e.maxX - e.w; e.dir = -1; }
          e.y = e.baseY + Math.sin(e.timer * 2.2) * 24;
        }
      } else if (e.type === 'turret') {
        e.dir = distX < 0 ? -1 : 1;
        if (Math.hypot(distX, distY) < 520) {
          e.stateTimer -= dt; e.chargeGlow = e.stateTimer < 0.65 ? (0.65 - e.stateTimer) / 0.65 : 0;
          if (e.stateTimer <= 0) {
            e.stateTimer = e.fireRate || 2.5; e.chargeGlow = 0;
            projectiles.push({ x: e.x + e.w / 2 + e.dir * 16, y: e.y - e.h * 0.6, vx: e.dir * 165, vy: 0, r: 8, life: 3.4, color: '#fb923c' });
            AudioSys.shoot();
          }
        } else e.chargeGlow = 0;
      } else if (e.type === 'charger') {
        if (e.state === 'patrol') {
          e.x += e.dir * 50 * dt; if (e.x < e.minX) { e.x = e.minX; e.dir = 1; } if (e.x + e.w > e.maxX) { e.x = e.maxX - e.w; e.dir = -1; }
          if (Math.abs(distX) < 250 && distY < 90) { e.state = 'windup'; e.stateTimer = 0.7; e.dir = distX < 0 ? -1 : 1; e.alertTimer = 0.7; AudioSys.alert(); }
        } else if (e.state === 'windup') { e.stateTimer -= dt; if (e.stateTimer <= 0) { e.state = 'charge'; e.stateTimer = 0.9; } }
        else if (e.state === 'charge') {
          e.x += e.dir * 195 * (e.speedMult || 1) * dt; e.stateTimer -= dt;
          if (e.x <= e.minX || e.x + e.w >= e.maxX || e.stateTimer <= 0) { e.x = Math.max(e.minX, Math.min(e.maxX - e.w, e.x)); e.state = 'recover'; e.stateTimer = 1.1; }
        } else if (e.state === 'recover') { e.stateTimer -= dt; if (e.stateTimer <= 0) e.state = 'patrol'; }
      } else if (e.type === 'golem') {
        if (e.state === 'patrol') {
          e.dir = Math.abs(distX) < 260 ? (distX < 0 ? -1 : 1) : e.dir; e.x += e.dir * 38 * (e.speedMult || 1) * dt;
          if (e.x < e.minX) { e.x = e.minX; e.dir = 1; } if (e.x + e.w > e.maxX) { e.x = e.maxX - e.w; e.dir = -1; }
          e.stateTimer -= dt; if (e.stateTimer <= 0 && Math.abs(distX) < 200 && distY < 90) { e.state = 'windup'; e.stateTimer = 0.65; e.alertTimer = 0.65; AudioSys.alert(); }
        } else if (e.state === 'windup') { e.stateTimer -= dt; if (e.stateTimer <= 0) { e.state = 'slam'; e.stateTimer = 0.75; shakeMag = 6; AudioSys.golemSlam(); shockwaves.push({ x: e.x + e.w / 2 - 12, y: e.y, vx: -180, life: 1.1 }); shockwaves.push({ x: e.x + e.w / 2 + 12, y: e.y, vx: 180, life: 1.1 }); } }
        else if (e.state === 'slam') { e.stateTimer -= dt; if (e.stateTimer <= 0) { e.state = 'patrol'; e.stateTimer = 2.0; } }
      } else if (e.isBoss && e.phaseRoarTimer > 0) {
        e.phaseRoarTimer -= dt;
        continue;
      } else if (e.type === 'boss_slime') {
        const playerAbove = pCy < e.y - 54 && Math.abs(distX) < 320;
        if (e.onGround) {
          e.stateTimer -= dt; e.dir = distX < 0 ? -1 : 1;
          if (playerAbove) e.aboveTimer += dt; else e.aboveTimer = 0;
          if (e.stateTimer <= 0 || e.aboveTimer > 0.55) {
            e.onGround = false;
            e.vy = e.aboveTimer > 0.55 ? -590 : -430;
            e.vx = e.dir * (e.aboveTimer > 0.55 ? 165 : 140);
            e.aboveTimer = 0; e.stateTimer = 1.35;
          }
        } else {
          const prevBot = e.y;
          e.vy += 1050 * dt; e.x += e.vx * dt; e.y += e.vy * dt;
          if (e.x < e.minX) { e.x = e.minX; e.vx = Math.abs(e.vx); e.dir = 1; }
          if (e.x + e.w > e.maxX) { e.x = e.maxX - e.w; e.vx = -Math.abs(e.vx); e.dir = -1; }
          if (e.vy >= 0) {
            for (const p of platforms) {
              if (p.crumbleState === 'gone') continue;
              if (prevBot <= p.y + 20 && e.x + e.w > p.x && e.x < p.x + p.w && e.y >= p.y && e.y <= p.y + p.h + 14) {
                e.y = p.y; e.vy = 0; e.vx = 0; e.onGround = true; shakeMag = 5; AudioSys.golemSlam();
                shockwaves.push({ x: e.x + e.w / 2 - 14, y: e.y, vx: -165, life: 1.1 });
                shockwaves.push({ x: e.x + e.w / 2 + 14, y: e.y, vx: 165, life: 1.1 });
                break;
              }
            }
          }
          if (e.y >= e.baseY) {
            e.y = e.baseY; e.vy = 0; e.vx = 0; e.onGround = true; shakeMag = 6; AudioSys.golemSlam();
            shockwaves.push({ x: e.x + e.w / 2 - 16, y: e.y, vx: -170, life: 1.25 });
            shockwaves.push({ x: e.x + e.w / 2 + 16, y: e.y, vx: 170, life: 1.25 });
          }
        }
      } else if (e.type === 'boss_magma') {
        const ph = e.bossPhase || 1;
        e.dir = distX < 0 ? -1 : 1;
        const playerAbove = pCy < e.y - 60 && Math.abs(distX) < 260;
        if (playerAbove) {
          const fleeDir = distX >= 0 ? -1 : 1;
          e.x += fleeDir * (ph === 2 ? 95 : 75) * dt;
          e.aboveTimer += dt;
          if (e.aboveTimer > 0.7) {
            e.aboveTimer = 0; AudioSys.shoot();
            projectiles.push({ x: e.x + e.w / 2, y: e.y - 54, vx: distX * 0.9, vy: -340, g: 520, r: 10, life: 2.6, color: '#f97316' });
            addPopup(e.x + e.w / 2, e.y - 72, 'ERUPT!', '#fb923c');
          }
        } else {
          e.aboveTimer = 0;
          e.x += Math.sign(distX) * (ph === 2 ? 64 : 46) * dt;
        }
        e.x = Math.max(e.minX, Math.min(e.maxX - e.w, e.x));
        e.attackCooldown -= dt;
        if (e.attackCooldown <= 0) {
          e.attackCooldown = ph === 2 ? 1.7 : 2.25;
          if (Math.random() < 0.55) {
            AudioSys.shoot();
            const count = ph === 2 ? 3 : 1;
            for (let i = 0; i < count; i++) {
              const vy = count === 1 ? 0 : (i - 1) * 70;
              projectiles.push({ x: e.x + e.w / 2 + e.dir * 28, y: e.y - 40, vx: e.dir * (190 + ph * 20), vy, r: 10, life: 3.4, color: '#f97316' });
            }
          } else {
            shakeMag = ph === 2 ? 9 : 7; AudioSys.golemSlam();
            const spd = ph === 2 ? 235 : 195;
            shockwaves.push({ x: e.x + e.w / 2 - 16, y: e.y, vx: -spd, life: 1.4 });
            shockwaves.push({ x: e.x + e.w / 2 + 16, y: e.y, vx: spd, life: 1.4 });
          }
        }
      } else if (e.type === 'boss_frost') {
        const ph = e.bossPhase || 1;
        const playerAbove = pCy < e.y - 54 && Math.abs(distX) < 340;
        if (!e.onGround) {
          const prevBot = e.y;
          e.vy += 1080 * dt; e.x += e.vx * dt; e.y += e.vy * dt;
          if (e.x < e.minX) { e.x = e.minX; e.vx = Math.abs(e.vx); e.dir = 1; }
          if (e.x + e.w > e.maxX) { e.x = e.maxX - e.w; e.vx = -Math.abs(e.vx); e.dir = -1; }
          if (e.vy >= 0) {
            for (const p of platforms) {
              if (p.crumbleState === 'gone') continue;
              if (prevBot <= p.y + 20 && e.x + e.w > p.x && e.x < p.x + p.w && e.y >= p.y && e.y <= p.y + p.h + 14) {
                e.y = p.y; e.vy = 0; e.vx = 0; e.onGround = true; shakeMag = 7; AudioSys.golemSlam();
                shockwaves.push({ x: e.x + e.w / 2 - 16, y: e.y, vx: -200, life: 1.2 });
                shockwaves.push({ x: e.x + e.w / 2 + 16, y: e.y, vx: 200, life: 1.2 });
                break;
              }
            }
          }
          if (e.y >= e.baseY) { e.y = e.baseY; e.vy = 0; e.vx = 0; e.onGround = true; shakeMag = 7; AudioSys.golemSlam(); }
        } else if (e.state === 'patrol') {
          e.dir = distX < 0 ? -1 : 1; e.x += e.dir * (58 + ph * 16) * dt;
          e.x = Math.max(e.minX, Math.min(e.maxX - e.w, e.x));
          if (playerAbove) e.aboveTimer += dt; else e.aboveTimer = 0;
          if (e.aboveTimer > 0.5) {
            e.aboveTimer = 0; e.onGround = false; e.vy = -590; e.vx = e.dir * 185; AudioSys.alert();
          } else {
            e.attackCooldown -= dt;
            if (e.attackCooldown <= 0) {
              e.state = 'charge'; e.stateTimer = 0.8; e.attackCooldown = ph === 2 ? 1.85 : 2.3; AudioSys.alert();
            }
          }
        } else {
          e.x += e.dir * (220 + ph * 34) * dt; e.stateTimer -= dt;
          if (e.x <= e.minX || e.x + e.w >= e.maxX || e.stateTimer <= 0) {
            e.x = Math.max(e.minX, Math.min(e.maxX - e.w, e.x));
            e.state = 'patrol'; shakeMag = 6; AudioSys.golemSlam();
            const shots = ph === 2 ? [-230, -155, 155, 230] : [-185, 185];
            for (const svx of shots) projectiles.push({ x: e.x + e.w / 2, y: e.y - 34, vx: svx, vy: ph === 2 ? -35 : 0, r: 9, life: 3.1, color: '#38bdf8' });
          }
        }
      } else if (e.type === 'boss_alien') {
        const ph = e.bossPhase || 1;
        e.dir = distX < 0 ? -1 : 1;
        const targetX = e.minX + ((Math.sin(e.timer * (0.9 + ph * 0.25)) * 0.5 + 0.5) * (e.maxX - e.minX - e.w));
        const targetY = 305 + Math.sin(e.timer * (1.8 + ph * 0.35)) * 68;
        e.x += (targetX - e.x) * Math.min(1, dt * (3.1 + ph * 0.7));
        e.y += (targetY - e.y) * Math.min(1, dt * (3.1 + ph * 0.7));
        e.quipTimer -= dt;
        if (e.quipTimer <= 0) {
          e.quipTimer = ph === 3 ? 2.8 : 4.1;
          const quips = ['Check!', 'Bold move.', 'Forked!', 'En passant!', 'Nice jump, human.', 'Your king trembles.', 'Sacrificed a pawn.', 'Theory says no.', 'Still no name!'];
          addPopup(e.x + e.w / 2, e.y - 18, quips[Math.floor(Math.random() * quips.length)], '#86efac');
        }
        e.attackCooldown -= dt;
        if (e.attackCooldown <= 0) {
          e.attackCooldown = ph === 3 ? 1.45 : ph === 2 ? 1.8 : 2.2;
          AudioSys.shoot();
          const cxA = e.x + e.w / 2, cyA = e.y + e.h / 2;
          const mode = Math.floor(Math.random() * (ph >= 2 ? 3 : 2));
          if (mode === 0) {
            const dirs = ph === 3 ? [[-1,-1],[1,-1],[-1,1],[1,1],[0,1],[0,-1]] : [[-1,-1],[1,-1],[-1,1],[1,1]];
            for (const [dx, dy] of dirs) projectiles.push({ x: cxA, y: cyA, vx: dx * (165 + ph * 18), vy: dy * (165 + ph * 18), r: 8.5, life: 2.9, color: '#4ade80', shape: 'chess' });
          } else if (mode === 1) {
            const count = ph === 3 ? 3 : ph === 2 ? 2 : 1;
            for (let i = 0; i < count; i++) {
              projectiles.push({ x: cxA, y: cyA, vx: Math.sign(distX) * (150 + i * 55), vy: -270 - i * 30, g: 470, r: 9.5, life: 2.9, color: '#fde047', shape: 'chess' });
            }
          } else {
            spawnBeam(pCx, '#4ade80', 48, 0.42);
            projectiles.push({ x: pCx, y: 120, vx: 0, vy: 280, r: 10, life: 2.2, color: '#22c55e', shape: 'chess' });
          }
        }
      } else if (SkywardEngine.enemyRegistry[e.type].kit) {
        bossKit(e, dt, { x: pCx, y: pCy });
      } else if (e.type === 'boss_knight') {
        knightAI(e, dt, distX, { x: pCx, y: pCy });
      } else if (e.type === 'boss_dragon') {
        const ph = e.bossPhase || 1;
        e.dir = distX < 0 ? -1 : 1;
        const sway = Math.sin(e.timer * (0.85 + ph * 0.22)) * 0.5 + 0.5;
        const targetX = e.minX + sway * (e.maxX - e.minX - e.w);
        const swoop = Math.sin(e.timer * (1.7 + ph * 0.3)) * (ph >= 3 ? 95 : 62);
        const targetY = 305 + swoop;
        e.x += (targetX - e.x) * Math.min(1, dt * (3.0 + ph * 0.6));
        e.y += (targetY - e.y) * Math.min(1, dt * (3.2 + ph * 0.6));
        e.attackCooldown -= dt;
        if (e.attackCooldown <= 0) {
          e.attackCooldown = ph === 4 ? 1.25 : ph === 3 ? 1.55 : ph === 2 ? 1.85 : 2.2;
          const cxD = e.x + e.w / 2 + e.dir * 38, cyD = e.y + e.h / 2 - 4;
          const roll = Math.random();
          if (roll < 0.46) {
            AudioSys.shoot();
            const ang = Math.atan2(pCy - cyD, pCx - cxD);
            const spread = ph === 4 ? [-0.42,-0.21,0,0.21,0.42] : ph === 3 ? [-0.3,0,0.3] : ph === 2 ? [-0.18,0.18] : [0];
            const spd = 215 + ph * 22;
            for (const da of spread) projectiles.push({ x: cxD, y: cyD, vx: Math.cos(ang + da) * spd, vy: Math.sin(ang + da) * spd, r: 11, life: 3.3, color: '#ef4444' });
          } else if (roll < 0.78) {
            shakeMag = 6; AudioSys.golemSlam();
            const mCnt = ph === 4 ? 4 : ph >= 2 ? 3 : 2;
            for (let i = 0; i < mCnt; i++) {
              const mx = e.minX + 60 + Math.random() * (e.maxX - e.minX - 120);
              projectiles.push({ x: mx, y: 120 - i * 45, vx: -25 + Math.random() * 50, vy: 210 + ph * 22, r: 11, life: 2.9, color: '#f97316' });
            }
          } else {
            AudioSys.bossRoar(); triggerBossFlash('#f97316', 0.22);
            spawnRing(e.x + e.w / 2, e.y + e.h / 2, 160, '#fde047', 6, 0.52);
            shockwaves.push({ x: e.x + e.w / 2 - 16, y: 500, vx: -(215 + ph * 22), life: 1.35 });
            shockwaves.push({ x: e.x + e.w / 2 + 16, y: 500, vx: (215 + ph * 22), life: 1.35 });
          }
        }
      }

      if (e.isBoss) bossExtras(e, dt, { x: pCx, y: pCy });
      const eyTop = e.isFlyer ? e.y : e.y - e.h;
      if (overlap(player.x, player.y, player.w, player.h, e.x, eyTop, e.w, e.h)) {
        const stomp = player.vy > 0 && (player.y + player.h - player.vy * dt <= eyTop + e.h * 0.6);
        const dashAtk = player.dashTimer > 0;
        if (stomp || dashAtk) {
          hitEnemy(e, getPlayerDamage(), dashAtk);
          if (stomp) { player.vy = keys.jumpHeld ? -500 : -375; player.jumpsLeft = 1; player.squashX = 0.8; player.squashY = 1.22; }
          else { player.vx = -player.facing * 120; player.dashTimer = 0; }
        } else {
          damagePlayer(contactDmg(e), (pCx < e.x + e.w / 2 ? -1 : 1) * 200);
        }
      }
    }

    for (let i = delayed.length - 1; i >= 0; i--) { const q = delayed[i]; q.t -= dt; if (q.t <= 0) { delayed.splice(i, 1); q.fn(); } }
    for (let i = hazards.length - 1; i >= 0; i--) {
      const z = hazards[i]; z.life -= dt;
      if (z.maxLife - z.life >= z.warn) { if (Math.random() < 0.5 && particles.length < 160) particles.push({ x: z.x + Math.random() * z.w, y: z.y - 10, vx: 0, vy: -70, size: 2.5, color: z.color, life: 0.5, maxLife: 0.5, g: 0 }); if (overlap(player.x + 4, player.y, player.w - 8, player.h, z.x, z.y - 64, z.w, 64)) damagePlayer(D(3), 0); }
      if (z.life <= 0) hazards.splice(i, 1);
    }
    for (const L of liquids) {
      if (gameMode === 'playing' && player.y + player.h > L.y + 12 && player.x + player.w > L.x && player.x < L.x + L.w) {
        spawnParticles(player.x + player.w / 2, L.y, 14, level.theme.liq || '#38bdf8', 170, 4, 300);
        if (player.invuln <= 0) damagePlayer(D(4), 0);
        if (gameMode === 'playing') respawnAtCheckpoint();
      }
    }
    for (let i = shockwaves.length - 1; i >= 0; i--) {
      const sw = shockwaves[i]; sw.x += sw.vx * dt; sw.life -= dt;
      if (overlap(player.x + 4, player.y + 4, player.w - 8, player.h - 4, sw.x - 10, sw.y - 18, 20, 18)) { damagePlayer(D(3), Math.sign(sw.vx) * 200); shockwaves.splice(i, 1); continue; }
      if (sw.life <= 0) shockwaves.splice(i, 1);
    }

    for (let i = projectiles.length - 1; i >= 0; i--) {
      const pr = projectiles[i]; if (pr.g) pr.vy += pr.g * dt;
      if (pr.home) { const ca = Math.atan2(pr.vy, pr.vx), sp2 = Math.hypot(pr.vx, pr.vy) || 150; let da = Math.atan2(player.y + 19 - pr.y, player.x + 14 - pr.x) - ca; da = Math.atan2(Math.sin(da), Math.cos(da)); const na = ca + Math.max(-1, Math.min(1, da)) * pr.home * dt; pr.vx = Math.cos(na) * Math.max(sp2, 150); pr.vy = Math.sin(na) * Math.max(sp2, 150); }
      pr.x += pr.vx * dt; pr.y += pr.vy * dt; pr.life -= dt;
      if (Math.random() < 0.6 && particles.length < 170) particles.push({ x: pr.x, y: pr.y, vx: 0, vy: 0, size: 2.6, color: pr.color || '#fb923c', life: 0.3, maxLife: 0.3, g: 0 });
      let hit = false;
      for (const p of platforms) {
        if (p.type !== 'bridge' && p.crumbleState !== 'gone' && pr.x + pr.r > p.x && pr.x - pr.r < p.x + p.w && pr.y + pr.r > p.y && pr.y - pr.r < p.y + p.h) { hit = true; break; }
      }
      if (!hit && overlap(player.x, player.y, player.w, player.h, pr.x - pr.r, pr.y - pr.r, pr.r * 2, pr.r * 2)) { damagePlayer(D(pr.dmg || 2), Math.sign(pr.vx || 1) * 180); hit = true; }
      if (hit || pr.life <= 0) { spawnParticles(pr.x, pr.y, 5, pr.color || '#fb923c', 95, 3, 60); projectiles.splice(i, 1); }
    }

    // Goal Portal (locked in boss stages until the boss is defeated!)
    const bossAlive = enemies.some(e => e.isBoss && e.alive);
    if (!bossAlive && overlap(player.x, player.y, player.w, player.h, level.goal.x, level.goal.y, 52, 72)) {
      completeLevel(); return;
    }

    for (let i = particles.length - 1; i >= 0; i--) { const pt = particles[i]; pt.life -= dt; if (pt.life <= 0) { particles.splice(i, 1); continue; } pt.vy += pt.g * dt; pt.x += pt.vx * dt; pt.y += pt.vy * dt; }
    for (let i = popups.length - 1; i >= 0; i--) { const pp = popups[i]; pp.life -= dt; pp.y -= 34 * dt; if (pp.life <= 0) popups.splice(i, 1); }

    const targetX = player.x + player.w / 2 + player.facing * 55 - viewW * 0.48;
    const targetY = player.y + player.h / 2 - viewH * 0.56;
    cam.x += (Math.max(0, Math.min(Math.max(0, level.worldW - viewW), targetX)) - cam.x) * Math.min(1, dt * 5.8);
    cam.y += (Math.max(0, Math.min(Math.max(0, level.worldH - viewH), targetY)) - cam.y) * Math.min(1, dt * 4.5);

    const canDrop = !!(player.onGround && player.ridingPlat && player.ridingPlat.type === 'bridge');
    if (canDrop !== lastDropVisible) { lastDropVisible = canDrop; if (btnTouchDown) btnTouchDown.classList.toggle('visible', canDrop); }
    updateHUD();
  }

  // =========================================================================
  // RENDERING
  // =========================================================================
  function drawCloud(x, y, s, topCol, botCol) {
    ctx.fillStyle = botCol;
    ctx.beginPath(); ctx.ellipse(x, y + 6 * s, 44 * s, 14 * s, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = topCol;
    ctx.beginPath();
    ctx.arc(x - 24 * s, y + 2 * s, 15 * s, 0, Math.PI * 2);
    ctx.arc(x - 4 * s, y - 9 * s, 21 * s, 0, Math.PI * 2);
    ctx.arc(x + 20 * s, y - 3 * s, 17 * s, 0, Math.PI * 2);
    ctx.arc(x + 34 * s, y + 4 * s, 12 * s, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawBackground() {
    const t = level.theme;
    if (!skyGradCache || skyGradTheme !== t || skyGradH !== viewH) {
      const g = ctx.createLinearGradient(0, 0, 0, viewH);
      g.addColorStop(0, t.skyTop); g.addColorStop(0.55, t.skyMid); g.addColorStop(1, t.skyBot);
      skyGradCache = g; skyGradTheme = t; skyGradH = viewH;
    }
    ctx.fillStyle = skyGradCache; ctx.fillRect(0, 0, viewW, viewH);

    if (t.particleMode === 'star') {
      const now = frameTime * 1.8;
      ctx.fillStyle = '#e0e7ff';
      for (const s of starsBg) { ctx.globalAlpha = 0.4 + Math.sin(now + s.phase) * 0.35; ctx.fillRect(s.x * viewW, s.y * viewH, s.r * 2, s.r * 2); }
      ctx.globalAlpha = 1;
    }

    const sunX = viewW * 0.78 - cam.x * 0.03, sunY = viewH * 0.22;
    if (t.skyProp === 'twinMoons') {
      ctx.fillStyle = t.sunGlow; ctx.globalAlpha = 0.35; ctx.beginPath(); ctx.arc(sunX, sunY, 85, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1; ctx.fillStyle = '#fde68a'; ctx.beginPath(); ctx.arc(sunX, sunY, 20, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#d6d3d1'; ctx.beginPath(); ctx.arc(viewW * 0.22 - cam.x * 0.02, viewH * 0.22, 22, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#a8a29e'; ctx.beginPath(); ctx.arc(viewW * 0.22 - cam.x * 0.02 - 6, viewH * 0.22 - 4, 6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#e7e5e4'; ctx.beginPath(); ctx.arc(viewW * 0.32 - cam.x * 0.015, viewH * 0.14, 10, 0, Math.PI * 2); ctx.fill();
    } else if (t.skyProp === 'crescent') {
      ctx.fillStyle = t.sunGlow; ctx.globalAlpha = 0.4; ctx.beginPath(); ctx.arc(sunX, sunY, 72, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1; ctx.fillStyle = '#e0e7ff'; ctx.beginPath(); ctx.arc(sunX, sunY, 30, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = t.skyTop; ctx.beginPath(); ctx.arc(sunX + 11, sunY - 6, 26, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = t.sunGlow; ctx.globalAlpha = 0.45; ctx.beginPath(); ctx.arc(sunX, sunY, 90, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 0.7; ctx.beginPath(); ctx.arc(sunX, sunY, 54, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1; ctx.fillStyle = t.sunColor; ctx.beginPath(); ctx.arc(sunX, sunY, 32, 0, Math.PI * 2); ctx.fill();
    }

    for (const c of clouds) {
      const cx = c.x - cam.x * 0.16;
      if (cx < -130 || cx > viewW + 130) continue;
      drawCloud(cx, c.y, c.scale, t.cloudTop, t.cloudBot);
    }

    drawHillLayer(t.hillFar, 0.14, 145, 0.0022, viewH * 0.76);
    drawHillLayer(t.hillMid, 0.25, 110, 0.0031, viewH * 0.84);
    drawHillLayer(t.hillNear, 0.38, 76, 0.0042, viewH * 0.93);
  }

  function drawHillLayer(color, parallax, amp, freq, baseY) {
    ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(0, viewH);
    for (let sx = 0; sx <= viewW + 64; sx += 64) {
      const wx = sx + cam.x * parallax;
      ctx.lineTo(sx, baseY - Math.abs(Math.sin(wx * freq) * amp + Math.cos(wx * freq * 0.47) * (amp * 0.35)));
    }
    ctx.lineTo(viewW, viewH); ctx.closePath(); ctx.fill();
  }

  function drawProp(pr, now) {
    const x = pr.x, y = pr.y, s = pr.scale || 1, v = pr.variant || 0;
    const sway = Math.sin(now * 2.1 + pr.phase) * 3.5 * s;
    const k = pr.kind;
    if (k === 'torch') { const f = Math.sin(now * 12 + pr.phase) * 2; ctx.fillStyle = '#57534e'; ctx.fillRect(x - 3, y - 34, 6, 34); ctx.fillStyle = '#a8a29e'; ctx.fillRect(x - 7, y - 38, 14, 6); GLOW(x, y - 48, 50, '#fdba74', 0.52); ctx.fillStyle = '#f97316'; ctx.beginPath(); ctx.moveTo(x - 6, y - 40); ctx.quadraticCurveTo(x - 8 + f, y - 54, x + f, y - 66); ctx.quadraticCurveTo(x + 8 + f, y - 54, x + 6, y - 40); ctx.fill(); ctx.fillStyle = '#fde047'; ctx.fillRect(x - 2 + f * 0.5, y - 54, 4, 11); return; }
    if (k === 'grass') {
      ctx.strokeStyle = v === 0 ? '#15803d' : v === 1 ? '#16a34a' : '#22c55e';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(x - 6 * s, y); ctx.lineTo(x - 9 * s + sway, y - 15 * s);
      ctx.moveTo(x, y); ctx.lineTo(x + sway * 1.15, y - 20 * s);
      ctx.moveTo(x + 6 * s, y); ctx.lineTo(x + 9 * s + sway, y - 14 * s);
      ctx.stroke();
    } else if (k === 'flower') {
      ctx.strokeStyle = '#15803d'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + sway * 0.7, y - 18 * s); ctx.stroke();
      ctx.fillStyle = v === 0 ? '#f472b6' : v === 1 ? '#facc15' : '#fb7185';
      ctx.beginPath(); ctx.arc(x + sway * 0.7, y - 19 * s, 5.5 * s, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fef9c3';
      ctx.beginPath(); ctx.arc(x + sway * 0.7, y - 19 * s, 2.2 * s, 0, Math.PI * 2); ctx.fill();
    } else if (k === 'bush') {
      ctx.fillStyle = v === 0 ? '#15803d' : '#166534';
      ctx.beginPath();
      ctx.arc(x - 10 * s, y - 7 * s, 10 * s, 0, Math.PI * 2);
      ctx.arc(x + 9 * s, y - 7 * s, 9 * s, 0, Math.PI * 2);
      ctx.arc(x, y - 13 * s, 12 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#4ade80';
      ctx.beginPath(); ctx.arc(x - 3 * s, y - 16 * s, 5 * s, 0, Math.PI * 2); ctx.fill();
    } else if (k === 'tree') {
      ctx.fillStyle = '#78350f'; ctx.fillRect(x - 5 * s, y - 48 * s, 10 * s, 48 * s);
      ctx.fillStyle = v === 0 ? '#16a34a' : '#15803d';
      ctx.beginPath();
      ctx.arc(x + sway * 0.4, y - 62 * s, 23 * s, 0, Math.PI * 2);
      ctx.arc(x - 14 * s + sway * 0.3, y - 48 * s, 16 * s, 0, Math.PI * 2);
      ctx.arc(x + 15 * s + sway * 0.3, y - 48 * s, 16 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#4ade80';
      ctx.beginPath(); ctx.arc(x - 5 * s + sway * 0.4, y - 67 * s, 9 * s, 0, Math.PI * 2); ctx.fill();
    } else if (k === 'mushroom') {
      ctx.fillStyle = '#fef3c7'; ctx.fillRect(x - 3.5 * s, y - 12 * s, 7 * s, 12 * s);
      ctx.fillStyle = v === 0 ? '#ef4444' : '#f97316';
      ctx.beginPath(); ctx.arc(x, y - 12 * s, 10 * s, Math.PI, 0); ctx.fill();
      ctx.fillStyle = '#fef9c3'; ctx.fillRect(x - 4 * s, y - 18 * s, 3 * s, 3 * s); ctx.fillRect(x + 2 * s, y - 16 * s, 2.5 * s, 2.5 * s);
    } else if (k === 'crystal') {
      const col = v === 0 ? '#f59e0b' : v === 1 ? '#fb923c' : '#fde047';
      ctx.fillStyle = col; ctx.globalAlpha = 0.25 + Math.sin(now * 3 + pr.phase) * 0.1;
      ctx.beginPath(); ctx.arc(x, y - 16 * s, 18 * s, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
      ctx.beginPath(); ctx.moveTo(x - 7 * s, y); ctx.lineTo(x - 2 * s, y - 28 * s); ctx.lineTo(x + 6 * s, y); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(x + 2 * s, y); ctx.lineTo(x + 11 * s, y - 19 * s); ctx.lineTo(x + 12 * s, y); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fef9c3'; ctx.fillRect(x - 2 * s, y - 20 * s, 2 * s, 10 * s);
    } else if (k === 'stalagmite') {
      ctx.fillStyle = '#44403c';
      ctx.beginPath(); ctx.moveTo(x - 10 * s, y); ctx.lineTo(x, y - 26 * s); ctx.lineTo(x + 10 * s, y); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#78716c';
      ctx.beginPath(); ctx.moveTo(x - 3 * s, y); ctx.lineTo(x, y - 26 * s); ctx.lineTo(x + 4 * s, y); ctx.closePath(); ctx.fill();
    } else if (k === 'lantern') {
      ctx.fillStyle = '#292524'; ctx.fillRect(x - 2, y - 34 * s, 4, 34 * s); ctx.fillRect(x - 2, y - 34 * s, 12 * s, 3);
      const lx = x + 9 * s + sway * 0.4, ly = y - 25 * s;
      ctx.fillStyle = 'rgba(251,191,36,0.28)'; ctx.beginPath(); ctx.arc(lx, ly, 13 * s, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fde047'; ctx.fillRect(lx - 4 * s, ly - 5 * s, 8 * s, 10 * s);
    } else if (k === 'shroom_glow') {
      ctx.fillStyle = '#a8a29e'; ctx.fillRect(x - 2.5 * s, y - 13 * s, 5 * s, 13 * s);
      ctx.fillStyle = 'rgba(251,146,60,0.28)'; ctx.beginPath(); ctx.arc(x, y - 14 * s, 13 * s, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fb923c'; ctx.beginPath(); ctx.arc(x, y - 13 * s, 9 * s, Math.PI, 0); ctx.fill();
    } else if (k === 'pine') {
      ctx.fillStyle = '#334155'; ctx.fillRect(x - 4 * s, y - 16 * s, 8 * s, 16 * s);
      for (let i = 0; i < 3; i++) {
        const w = (24 - i * 5) * s, by = y - (14 + i * 16) * s;
        ctx.fillStyle = i === 2 ? '#bae6fd' : '#0369a1';
        ctx.beginPath(); ctx.moveTo(x - w, by); ctx.lineTo(x + sway * 0.3, by - 26 * s); ctx.lineTo(x + w, by); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#f0f9ff';
        ctx.beginPath(); ctx.moveTo(x - w * 0.55, by - 11 * s); ctx.lineTo(x + sway * 0.3, by - 26 * s); ctx.lineTo(x + w * 0.55, by - 11 * s); ctx.closePath(); ctx.fill();
      }
    } else if (k === 'ice_spire') {
      ctx.fillStyle = '#7dd3fc';
      ctx.beginPath(); ctx.moveTo(x - 9 * s, y); ctx.lineTo(x, y - 34 * s); ctx.lineTo(x + 9 * s, y); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#e0f2fe';
      ctx.beginPath(); ctx.moveTo(x - 2 * s, y); ctx.lineTo(x, y - 34 * s); ctx.lineTo(x + 6 * s, y); ctx.closePath(); ctx.fill();
    } else if (k === 'snowdrift') {
      ctx.fillStyle = '#e0f2fe';
      ctx.beginPath(); ctx.ellipse(x, y, 22 * s, 9 * s, 0, Math.PI, 0); ctx.fill();
    } else if (k === 'frost_bush') {
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath(); ctx.arc(x - 7 * s, y - 6 * s, 7 * s, 0, Math.PI * 2); ctx.arc(x + 7 * s, y - 6 * s, 7 * s, 0, Math.PI * 2); ctx.arc(x, y - 11 * s, 9 * s, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f0f9ff'; ctx.beginPath(); ctx.arc(x, y - 14 * s, 5 * s, 0, Math.PI * 2); ctx.fill();
    } else if (k === 'mars_rock') {
      ctx.fillStyle = '#7c2d12';
      ctx.beginPath(); ctx.moveTo(x - 16 * s, y); ctx.lineTo(x - 10 * s, y - 18 * s); ctx.lineTo(x + 6 * s, y - 22 * s); ctx.lineTo(x + 16 * s, y); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#c2410c';
      ctx.beginPath(); ctx.moveTo(x - 4 * s, y - 19 * s); ctx.lineTo(x + 6 * s, y - 22 * s); ctx.lineTo(x + 13 * s, y - 4 * s); ctx.closePath(); ctx.fill();
    } else if (k === 'alien_fern') {
      ctx.strokeStyle = '#22c55e'; ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(x, y); ctx.quadraticCurveTo(x - 10 * s, y - 14 * s, x - 14 * s + sway, y - 24 * s);
      ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 10 * s, y - 14 * s, x + 14 * s + sway, y - 24 * s);
      ctx.stroke();
      ctx.fillStyle = '#4ade80';
      ctx.beginPath(); ctx.arc(x - 14 * s + sway, y - 24 * s, 3.5 * s, 0, Math.PI * 2); ctx.arc(x + 14 * s + sway, y - 24 * s, 3.5 * s, 0, Math.PI * 2); ctx.fill();
    } else if (k === 'antenna') {
      ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 34 * s); ctx.stroke();
      const blink = Math.sin(now * 5 + pr.phase) > 0;
      ctx.fillStyle = blink ? '#4ade80' : '#ef4444';
      ctx.beginPath(); ctx.arc(x, y - 36 * s, 4 * s, 0, Math.PI * 2); ctx.fill();
    } else if (k === 'mars_arch') {
      ctx.strokeStyle = '#9a3412'; ctx.lineWidth = 6 * s;
      ctx.beginPath(); ctx.arc(x, y, 22 * s, Math.PI, 0); ctx.stroke();
    } else if (k === 'pillar') {
      ctx.fillStyle = '#334155'; ctx.fillRect(x - 8 * s, y - 46 * s, 16 * s, 46 * s);
      ctx.fillStyle = '#64748b'; ctx.fillRect(x - 11 * s, y - 50 * s, 22 * s, 6 * s); ctx.fillRect(x - 10 * s, y - 6 * s, 20 * s, 6 * s);
    } else if (k === 'brazier') {
      ctx.fillStyle = '#1e293b'; ctx.fillRect(x - 3 * s, y - 22 * s, 6 * s, 22 * s);
      ctx.fillStyle = '#475569'; ctx.fillRect(x - 10 * s, y - 26 * s, 20 * s, 6 * s);
      const flick = Math.sin(now * 14 + pr.phase) * 3 * s;
      ctx.fillStyle = '#a855f7'; ctx.beginPath(); ctx.moveTo(x - 7 * s, y - 26 * s); ctx.lineTo(x, y - 42 * s + flick); ctx.lineTo(x + 7 * s, y - 26 * s); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fde047'; ctx.beginPath(); ctx.arc(x, y - 30 * s, 3.5 * s, 0, Math.PI * 2); ctx.fill();
    } else if (k === 'banner') {
      ctx.fillStyle = '#94a3b8'; ctx.fillRect(x - 2, y - 48 * s, 4, 48 * s);
      ctx.fillStyle = v === 0 ? '#6d28d9' : '#991b1b';
      ctx.beginPath(); ctx.moveTo(x + 2, y - 46 * s); ctx.lineTo(x + 22 * s + sway * 1.1, y - 36 * s); ctx.lineTo(x + 2, y - 24 * s); ctx.closePath(); ctx.fill();
    } else if (k === 'obelisk') {
      ctx.fillStyle = '#1e1b4b';
      ctx.beginPath(); ctx.moveTo(x - 8 * s, y); ctx.lineTo(x - 6 * s, y - 38 * s); ctx.lineTo(x, y - 48 * s); ctx.lineTo(x + 6 * s, y - 38 * s); ctx.lineTo(x + 8 * s, y); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#c084fc'; ctx.fillRect(x - 1.5, y - 34 * s, 3, 20 * s);
    } else if (k === 'char_tree') {
      ctx.strokeStyle = '#1c1917'; ctx.lineWidth = 4 * s;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 2 * s, y - 34 * s); ctx.lineTo(x - 14 * s, y - 46 * s); ctx.moveTo(x - 1 * s, y - 24 * s); ctx.lineTo(x + 12 * s, y - 38 * s); ctx.stroke();
    } else if (k === 'lava_rock') {
      ctx.fillStyle = '#292524';
      ctx.beginPath(); ctx.moveTo(x - 14 * s, y); ctx.lineTo(x - 5 * s, y - 18 * s); ctx.lineTo(x + 10 * s, y - 14 * s); ctx.lineTo(x + 14 * s, y); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ef4444'; ctx.fillRect(x - 4 * s, y - 10 * s, 8 * s, 3 * s);
    } else if (k === 'ember_vent') {
      ctx.fillStyle = '#450a0a'; ctx.fillRect(x - 10 * s, y - 6 * s, 20 * s, 6 * s);
      const gh = (10 + Math.abs(Math.sin(now * 6 + pr.phase)) * 12) * s;
      ctx.fillStyle = 'rgba(249,115,22,0.7)'; ctx.fillRect(x - 4 * s, y - 6 * s - gh, 8 * s, gh);
    } else if (k === 'obsidian_spire') {
      ctx.fillStyle = '#1c1917';
      ctx.beginPath(); ctx.moveTo(x - 8 * s, y); ctx.lineTo(x, y - 36 * s); ctx.lineTo(x + 8 * s, y); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ef4444'; ctx.fillRect(x - 1, y - 24 * s, 2, 16 * s);
    }
  }

  function drawPlatform(p) {
    if (p.crumbleState === 'gone') { ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.lineWidth = 2; ctx.strokeRect(p.x, p.y, p.w, p.h); return; }
    const t = level.theme, px = p.x + (p.crumbleState === 'shake' ? (Math.random() - 0.5) * 4 : 0), py = p.y;
    if (p.type !== 'solid') { drawPlanks(p, px, py, t); return; }
    drawSolid(p, px, py, t);
  }

  const _tileCache = Object.create(null);
  const _liqGradCache = Object.create(null);
  function _getTileAtlas(t) {
    const st = t.tile || 'dirt';
    const key = st + '|' + t.platBody + '|' + t.platBodyDark + '|' + t.platTop + '|' + t.platTopHi;
    let atlas = _tileCache[key];
    if (atlas) return atlas;
    atlas = document.createElement('canvas');
    atlas.width = 32 * 14; atlas.height = 48;
    const tc = atlas.getContext('2d');
    for (let v = 0; v < 7; v++) {
      for (let isTop = 0; isTop <= 1; isTop++) {
        const ox = (v + isTop * 7) * 32, oy = 12;
        tc.fillStyle = (v & 1) ? t.platBody : t.platBodyDark;
        tc.fillRect(ox, oy, 32, 32);
        tc.fillStyle = 'rgba(0,0,0,0.18)';
        tc.fillRect(ox, oy + 30, 32, 2);
        tc.fillRect(ox + 30, oy, 2, 32);
        if (st === 'brick' || st === 'obsidian') {
          tc.fillStyle = 'rgba(0,0,0,0.3)';
          tc.fillRect(ox, oy + 15, 32, 2);
          tc.fillRect(ox + (v % 2 ? 10 : 22), oy, 2, 16);
          tc.fillRect(ox + (v % 2 ? 22 : 10), oy + 17, 2, 15);
          if (st === 'obsidian' && v < 3) { tc.fillStyle = 'rgba(192,132,252,0.5)'; tc.fillRect(ox + 6 + v * 5, oy + 6, 3, 18); }
        } else if (st === 'lava') {
          tc.fillStyle = 'rgba(251,146,60,0.62)';
          tc.fillRect(ox + 4 + v * 3, oy + 8, 12, 3);
          tc.fillRect(ox + 12, oy + 8, 3, 14);
        } else if (st === 'ice') {
          tc.fillStyle = 'rgba(255,255,255,0.18)';
          tc.beginPath(); tc.moveTo(ox, oy + 32); tc.lineTo(ox + 18, oy); tc.lineTo(ox + 28, oy); tc.lineTo(ox + 8, oy + 32); tc.fill();
        } else if (st === 'sand') {
          tc.fillStyle = 'rgba(255,237,180,0.35)'; tc.fillRect(ox, oy + 8 + (v % 3) * 6, 32, 3);
          tc.fillStyle = 'rgba(120,53,15,0.25)'; tc.fillRect(ox + v * 4, oy + 22, 8, 3);
        } else if (st === 'coral') {
          tc.fillStyle = 'rgba(244,114,182,0.55)';
          tc.fillRect(ox + 6 + v * 3, oy + 14, 4, 12);
          tc.fillRect(ox + 2 + v * 3, oy + 14, 12, 3);
        } else if (st === 'void') {
          tc.fillStyle = 'rgba(240,171,252,0.62)';
          tc.fillRect(ox + ((v * 11) % 24), oy + ((v * 17) % 24), 3, 3);
          tc.fillRect(ox + ((v * 7 + 13) % 22), oy + ((v * 5 + 9) % 22), 2, 2);
        } else if (st === 'rock') {
          tc.fillStyle = 'rgba(0,0,0,0.28)';
          tc.fillRect(ox + v * 3, oy + 10, 14, 2);
          tc.fillRect(ox + 8 + v * 2, oy + 12, 2, 10);
        } else {
          tc.fillStyle = 'rgba(0,0,0,0.2)';
          tc.fillRect(ox + 4 + v * 3, oy + 9, 5, 4);
          tc.fillRect(ox + 20 - v * 2, oy + 21, 6, 4);
        }
        if (isTop) {
          tc.fillStyle = t.platTop; tc.fillRect(ox, oy - 1, 32, 13);
          tc.fillStyle = t.platTopHi; tc.fillRect(ox, oy - 1, 32, 4);
          if (st === 'dirt' || st === 'moss') {
            tc.fillStyle = t.platTop;
            for (let i = 0; i < 3; i++) {
              const bx = ox + 3 + i * 10 + (v % 3);
              tc.beginPath(); tc.moveTo(bx, oy + 12); tc.lineTo(bx + 3, oy + 16 + ((v + i) % 4)); tc.lineTo(bx + 6, oy + 12); tc.fill();
            }
          } else if (st === 'ice') {
            tc.fillStyle = t.platTopHi; tc.beginPath(); tc.arc(ox + 16, oy - 1, 8 + v, Math.PI, 0); tc.fill();
          } else if (st === 'lava') {
            tc.fillStyle = 'rgba(253,224,71,0.75)'; tc.fillRect(ox + 6, oy + 4, 20, 3);
          } else if (st === 'coral' && v < 3) {
            tc.fillStyle = '#f472b6'; tc.fillRect(ox + 10, oy - 7 - v * 2, 4, 8 + v * 2); tc.fillRect(ox + 16, oy - 5, 3, 6);
          } else if (st === 'sand') {
            tc.fillStyle = t.platTopHi; tc.fillRect(ox + 6, oy + 6, 14, 2);
          }
        }
      }
    }
    return (_tileCache[key] = atlas);
  }

  function drawPlanks(p, px, py, t) {
    const mv = p.type === 'moving', cr = p.type === 'crumble', sh = cr && p.crumbleState === 'shake';
    const base = mv ? '#475569' : cr ? (sh ? '#b91c1c' : '#78716c') : t.bridge, hi = mv ? '#cbd5e1' : cr ? '#e7e5e4' : t.platTopHi;
    ctx.fillStyle = base; ctx.fillRect(px, py, p.w, p.h);
    ctx.fillStyle = hi; ctx.globalAlpha = 0.55; ctx.fillRect(px + 1, py + 1, p.w - 2, 4); ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(px, py + p.h - 3, p.w, 3);
    for (let x = px; x < px + p.w; x += 32) {
      const w = Math.min(32, px + p.w - x);
      ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(x + w - 2, py, 2, p.h);
      if (mv) { ctx.fillStyle = '#38bdf8'; ctx.globalAlpha = 0.6 + 0.4 * Math.sin(frameTime * 6 + x); ctx.fillRect(x + 11, py + 10, 10, 5); ctx.globalAlpha = 1; }
      else if (cr) { ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(x + 8, py, 2, 12); ctx.fillRect(x + 20, py + 8, 2, 14); }
      else { ctx.fillStyle = '#1c1917'; ctx.fillRect(x + 4, py + 9, 3, 3); ctx.fillRect(x + w - 7, py + 9, 3, 3); }
    }
  }

  function drawLiquids() {
    const c = level.theme.liq || '#38bdf8', now = frameTime;
    for (const L of liquids) {
      if (L.x + L.w < cam.x - 40 || L.x > cam.x + viewW + 40) continue;
      const y = L.y, gKey = c + '|' + (y | 0);
      let lg = _liqGradCache[gKey];
      if (!lg) { lg = ctx.createLinearGradient(0, y, 0, y + 160); lg.addColorStop(0, c); lg.addColorStop(1, '#020617'); _liqGradCache[gKey] = lg; }
      const wv = x => y + Math.sin(now * 2.2 + x * 0.06) * 3;
      ctx.fillStyle = lg; ctx.beginPath(); ctx.moveTo(L.x, y + 220); ctx.lineTo(L.x, y);
      for (let x = L.x; x <= L.x + L.w; x += 24) ctx.lineTo(x, wv(x));
      ctx.lineTo(L.x + L.w, y + 220); ctx.closePath(); ctx.globalAlpha = 0.92; ctx.fill(); ctx.globalAlpha = 1;
      ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 2; ctx.beginPath();
      for (let x = L.x; x <= L.x + L.w; x += 24) x === L.x ? ctx.moveTo(x, wv(x)) : ctx.lineTo(x, wv(x));
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      for (let i = 0; i < Math.floor(L.w / 64) + 1; i++) { const bx = L.x + ((i * 53 + now * 18) % L.w), by = y + 44 - ((now * 30 + i * 29) % 44); ctx.fillRect(bx - 2, by - 2, 4, 4); }
    }
  }

  function drawHazards() {
    const now = frameTime;
    for (const z of hazards) {
      if (z.x + z.w < cam.x - 40 || z.x > cam.x + viewW + 40) continue;
      if (z.maxLife - z.life < z.warn) { ctx.globalAlpha = 0.35 + 0.3 * Math.sin(now * 30); ctx.fillStyle = z.color; ctx.fillRect(z.x, z.y - 4, z.w, 4); ctx.globalAlpha = 1; continue; }
      for (let x = z.x; x < z.x + z.w; x += 14) {
        const h = 40 + 30 * Math.abs(Math.sin(now * 9 + x * 0.2));
        ctx.fillStyle = z.color; ctx.globalAlpha = 0.85; ctx.beginPath(); ctx.moveTo(x, z.y); ctx.quadraticCurveTo(x + 3, z.y - h * 0.6, x + 7, z.y - h); ctx.quadraticCurveTo(x + 11, z.y - h * 0.5, x + 14, z.y); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.globalAlpha = 0.6; ctx.fillRect(x + 5, z.y - h * 0.5, 3, h * 0.5);
      }
      ctx.globalAlpha = 1;
    }
  }

  function drawSolid(p, px, py, t) {
    const atlas = _getTileAtlas(t);
    const x0 = Math.max(px, Math.floor((cam.x - 32) / 32) * 32);
    const x1 = Math.min(px + p.w, cam.x + viewW + 32);
    const yEnd = Math.min(py + p.h, cam.y + viewH + 32);
    const rowW = x1 - x0;
    if (rowW <= 0) return;
    for (let y = py; y < yEnd; y += 32) {
      const dy = y - py;
      if (dy > 160) {
        ctx.fillStyle = t.platBodyDark; ctx.fillRect(x0, y, rowW, yEnd - y);
        ctx.fillStyle = 'rgba(0,0,0,0.48)'; ctx.fillRect(x0, y, rowW, yEnd - y);
        break;
      }
      const isTop = y === py;
      for (let x = x0; x < x1; x += 32) {
        const w = Math.min(32, x1 - x);
        const h = ((x >> 5) * 73856093 ^ (y >> 5) * 19349663) >>> 0;
        const v = h % 7;
        ctx.drawImage(atlas, (v + (isTop ? 7 : 0)) * 32, 0, w, 44, x, y - 12, w, 44);
      }
      if (dy > 0) {
        ctx.fillStyle = 'rgba(0,0,0,' + Math.min(0.45, dy / 420) + ')';
        ctx.fillRect(x0, y, rowW, 32);
      }
    }
  }

  function drawEnemy(e) {
    if (!e.alive) return;
    const t = level.theme;
    const tm = e.timer || 0;
    const d = e.dir || 1;
    const hurt = e.hurtTimer > 0;
    const hurtShake = hurt ? Math.sin(frameTime * 80) * 3 : 0;
    const cx = e.x + e.w / 2 + hurtShake;
    const top = e.isFlyer ? e.y : e.y - e.h;
    const flash = hurt && Math.floor(e.hurtTimer * 28) % 2 === 0;
    const moving = Math.abs(e.vx || 0) > 4;
    const blink = Math.sin(tm * 1.1 + e.x * 0.03) > 0.96;
    if (flash) ctx.globalAlpha = 0.52;

    if (!e.isBoss && !e.miniRender && drawEntityArt(e, cx, top, t)) {
    } else if (e.type === 'slime') {
      const sq = Math.sin(tm * (moving ? 9.5 : 4.2)) * (moving ? 0.14 : 0.06) + (hurt ? -0.18 : 0);
      const sx = 1 + sq, sy = 1 - sq;
      ctx.fillStyle = 'rgba(0,0,0,0.26)'; ctx.beginPath(); ctx.ellipse(cx, e.y, 17 * sx, 3.5, 0, 0, 6.283); ctx.fill();
      ctx.save(); ctx.translate(cx, e.y); ctx.scale(sx, sy);
      ctx.fillStyle = '#0f172a';
      ctx.beginPath(); ctx.arc(0, -12, 18, Math.PI, 0); ctx.lineTo(19, 0); ctx.lineTo(-19, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = t.slimeCol;
      ctx.beginPath(); ctx.arc(0, -12, 16, Math.PI, 0); ctx.lineTo(17, -1); ctx.lineTo(-17, -1); ctx.closePath(); ctx.fill();
      ctx.fillStyle = t.slimeHi; ctx.fillRect(-9, -22, 9, 5); ctx.fillRect(-12, -16, 4, 3);
      // Subtle translucent bubbles & dark base rim
      ctx.fillStyle = 'rgba(255,255,255,0.28)'; ctx.fillRect(6, -9, 3, 3); ctx.fillRect(-6, -7, 2, 2);
      ctx.fillStyle = 'rgba(0,0,0,0.2)'; ctx.fillRect(-16, -4, 32, 3);
      ctx.fillStyle = '#0f172a';
      const eh = blink ? 1.5 : 4;
      ctx.fillRect(d * 5 - 5, -12 + (4 - eh), 4, eh); ctx.fillRect(d * 5 + 2, -12 + (4 - eh), 4, eh);
      ctx.restore();
    } else if (e.type === 'hopper') {
      const sq = Math.max(0, Math.min(1, e.squish || 0));
      const hopStretch = e.onGround ? sq * 7 : -3;
      const bodyY = e.y - 26 + hopStretch;
      const bodyH = 20 - hopStretch * 0.7;
      ctx.fillStyle = 'rgba(0,0,0,0.26)'; ctx.beginPath(); ctx.ellipse(cx, e.y, 17, 3.5, 0, 0, 6.283); ctx.fill();
      // Legs grounded flush on e.y
      ctx.fillStyle = '#0f172a'; ctx.fillRect(cx - 17, e.y - 9, 8, 9); ctx.fillRect(cx + 9, e.y - 9, 8, 9);
      ctx.fillStyle = t.hopperLeg; ctx.fillRect(cx - 15, e.y - 8, 5, 8); ctx.fillRect(cx + 10, e.y - 8, 5, 8);
      // Body
      ctx.fillStyle = '#0f172a'; ctx.fillRect(cx - 18, bodyY - 2, 36, bodyH + 4);
      ctx.fillStyle = t.hopperCol; ctx.fillRect(cx - 16, bodyY, 32, bodyH);
      ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fillRect(cx - 14, bodyY + 2, 28, 4);
      // Belly stripe & tiny ear nubs
      ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.fillRect(cx - 16, bodyY + bodyH - 4, 32, 4);
      ctx.fillStyle = t.hopperCol; ctx.fillRect(cx - 13, bodyY - 5, 5, 4); ctx.fillRect(cx + 8, bodyY - 5, 5, 4);
      // Eyes track body squish properly!
      ctx.fillStyle = '#fff'; ctx.fillRect(cx + d * 4 - 8, bodyY + 4, 6, 6); ctx.fillRect(cx + d * 4 + 2, bodyY + 4, 6, 6);
      ctx.fillStyle = '#0f172a'; ctx.fillRect(cx + d * 5 - 6, bodyY + 6, 3, blink ? 1 : 3); ctx.fillRect(cx + d * 5 + 4, bodyY + 6, 3, blink ? 1 : 3);
    } else if (e.type === 'drone') {
      const cy = top + e.h / 2 + Math.sin(tm * 5.2) * 2.5;
      const wing = Math.sin(tm * 20) * 6;
      const tilt = moving ? d * 0.14 : 0;
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(tilt);
      ctx.fillStyle = '#0f172a'; ctx.fillRect(-15, -19 + wing * 0.4, 11, 14); ctx.fillRect(4, -19 - wing * 0.4, 11, 14);
      ctx.fillStyle = t.droneWing; ctx.fillRect(-14, -18 + wing * 0.4, 9, 12); ctx.fillRect(5, -18 - wing * 0.4, 9, 12);
      ctx.fillStyle = '#0f172a'; ctx.beginPath(); ctx.ellipse(0, 0, 19, 14, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = t.droneCol; ctx.beginPath(); ctx.ellipse(0, 0, 17, 12, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fillRect(-9, -9, 16, 4);
      // Side armor band & tiny rear thruster spark
      ctx.fillStyle = 'rgba(0,0,0,0.2)'; ctx.fillRect(-15, 3, 30, 3);
      ctx.fillStyle = '#38bdf8'; ctx.fillRect(-d * 18 - 2, -2, 4, 4);
      ctx.fillStyle = hurt ? '#ef4444' : '#fef08a'; ctx.fillRect(d * 7 - 2, -4, 6, 6);
      ctx.restore();
    } else if (e.type === 'wisp') {
      const cy = top + e.h / 2 + Math.sin(tm * 4.5) * 3;
      const alert = e.alertTimer > 0;
      const auraR = (alert ? 23 : 20) + Math.sin(tm * (alert ? 14 : 5)) * 2.5;
      ctx.fillStyle = alert ? 'rgba(244,63,94,0.3)' : 'rgba(139,92,246,0.28)';
      ctx.beginPath(); ctx.arc(cx, cy, auraR, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.beginPath(); ctx.arc(cx, cy, 14.5, Math.PI, 0); ctx.lineTo(cx + 13.5, cy + 13); ctx.lineTo(cx - 13.5, cy + 13); ctx.closePath(); ctx.fill();
      ctx.fillStyle = alert ? '#f43f5e' : '#7c3aed';
      const wave = Math.sin(tm * 10) * 3;
      ctx.beginPath(); ctx.arc(cx, cy, 13, Math.PI, 0);
      ctx.lineTo(cx + 12, cy + 12 + wave * 0.4); ctx.lineTo(cx + 4, cy + 8 - wave * 0.4); ctx.lineTo(cx - 4, cy + 12 + wave * 0.4); ctx.lineTo(cx - 12, cy + 10);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.28)'; ctx.fillRect(cx - 7, cy - 9, 8, 4);
      ctx.fillStyle = alert ? '#fff' : '#fef08a';
      ctx.fillRect(cx + d * 3 - 5, cy - 3, 4, 4); ctx.fillRect(cx + d * 3 + 2, cy - 3, 4, 4);
    } else if (e.type === 'turret') {
      const recoil = (e.chargeGlow > 0.85) ? -d * 3 : 0;
      const pulse = Math.sin(tm * 4) * 1;
      ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.fillRect(cx - 20, e.y - 2, 40, 4);
      // Base grounded flush on e.y
      ctx.fillStyle = '#0f172a'; ctx.fillRect(cx - 20, e.y - 15, 40, 15);
      ctx.fillStyle = '#475569'; ctx.fillRect(cx - 18, e.y - 13, 36, 13);
      ctx.fillStyle = '#64748b'; ctx.fillRect(cx - 16, e.y - 12, 32, 3);
      // Body
      ctx.fillStyle = '#0f172a'; ctx.fillRect(cx - 16, e.y - 42, 32, 30);
      ctx.fillStyle = t.turretCol; ctx.fillRect(cx - 14, e.y - 40, 28, 28);
      ctx.fillStyle = 'rgba(255,255,255,0.2)'; ctx.fillRect(cx - 12, e.y - 38, 24, 5);
      // Corner rivets & top antenna
      ctx.fillStyle = '#94a3b8'; ctx.fillRect(cx - 11, e.y - 18, 3, 3); ctx.fillRect(cx + 8, e.y - 18, 3, 3);
      ctx.fillStyle = '#475569'; ctx.fillRect(cx - 2, e.y - 47, 4, 6);
      ctx.fillStyle = e.chargeGlow > 0.5 ? '#ef4444' : '#38bdf8'; ctx.fillRect(cx - 2, e.y - 49, 4, 3);
      // Barrel with recoil
      const bx = cx + (d > 0 ? 8 : -22) + recoil;
      ctx.fillStyle = '#0f172a'; ctx.fillRect(bx - 1, e.y - 32, 16, 12);
      ctx.fillStyle = '#1e293b'; ctx.fillRect(bx, e.y - 31, 14, 10);
      if (e.chargeGlow > 0) {
        ctx.fillStyle = '#fef08a'; ctx.globalAlpha = 0.5 + e.chargeGlow * 0.45;
        ctx.beginPath(); ctx.arc(cx + d * 22 + recoil, e.y - 26, 4 + e.chargeGlow * 6, 0, 6.283); ctx.fill();
        ctx.globalAlpha = flash ? 0.52 : 1;
      }
      ctx.fillStyle = e.chargeGlow > 0.5 ? '#ef4444' : '#fef08a';
      ctx.fillRect(cx + d * 3 - 2, e.y - 29 + pulse * 0.3, 6, 6);
    } else if (e.type === 'charger') {
      const windup = e.state === 'windup', charging = e.state === 'charge';
      const x = cx + (windup ? Math.sin(tm * 55) * 3 : 0);
      const bob = charging ? Math.abs(Math.sin(tm * 18)) * -3 : (moving ? Math.abs(Math.sin(tm * 8)) * -2 : Math.sin(tm * 3) * 1);
      const leg = (charging || moving) ? Math.sin(tm * (charging ? 20 : 9)) * 4 : 0;
      ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(x, e.y, 22, 4, 0, 0, 6.283); ctx.fill();
      // FIXED: Grounded sturdy hooves/legs reaching flush to e.y!
      ctx.fillStyle = '#0f172a'; ctx.fillRect(x - 16 + leg, e.y - 9, 10, 9); ctx.fillRect(x + 6 - leg, e.y - 9, 10, 9);
      ctx.fillStyle = '#334155'; ctx.fillRect(x - 14 + leg, e.y - 8, 6, 8); ctx.fillRect(x + 8 - leg, e.y - 8, 6, 8);
      // Armored body
      ctx.fillStyle = '#0f172a'; ctx.fillRect(x - 23, e.y - 36 + bob, 46, 30);
      ctx.fillStyle = t.chargerCol; ctx.fillRect(x - 21, e.y - 34 + bob, 42, 26);
      ctx.fillStyle = charging ? '#ef4444' : (windup ? '#fb923c' : '#94a3b8'); ctx.fillRect(x - 18, e.y - 32 + bob, 36, 8);
      // Armor plate seam & shoulder rivets
      ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.fillRect(x - 21, e.y - 13 + bob, 42, 3);
      ctx.fillStyle = '#e2e8f0'; ctx.fillRect(x - 16, e.y - 29 + bob, 3, 3); ctx.fillRect(x + 13, e.y - 29 + bob, 3, 3);
      // Ramming horn
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath(); ctx.moveTo(x + d * 18, e.y - 24 + bob); ctx.lineTo(x + d * 30, e.y - 32 + bob); ctx.lineTo(x + d * 18, e.y - 14 + bob); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fbbf24'; ctx.fillRect(x + (d > 0 ? 4 : -16), e.y - 20 + bob, 12, 6);
    } else if (e.type === 'golem') {
      const leg = moving ? Math.sin(tm * 5.5) * 4 : 0;
      const bob = moving ? Math.abs(Math.sin(tm * 5.5)) * -2 : Math.sin(tm * 2.5) * 1.2;
      ctx.fillStyle = 'rgba(0,0,0,0.32)'; ctx.beginPath(); ctx.ellipse(cx, e.y, 24, 4.5, 0, 0, 6.283); ctx.fill();
      // Legs grounded flush on e.y
      ctx.fillStyle = '#0f172a'; ctx.fillRect(cx - 19 + leg, e.y - 12, 14, 12); ctx.fillRect(cx + 5 - leg, e.y - 12, 14, 12);
      ctx.fillStyle = '#1e293b'; ctx.fillRect(cx - 17 + leg, e.y - 10, 10, 10); ctx.fillRect(cx + 7 - leg, e.y - 10, 10, 10);
      // Stone torso & head cap
      ctx.fillStyle = '#0f172a'; ctx.fillRect(cx - 24, e.y - 46 + bob, 48, 38);
      ctx.fillStyle = t.golemCol; ctx.fillRect(cx - 22, e.y - 44 + bob, 44, 34);
      ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fillRect(cx - 20, e.y - 42 + bob, 40, 6);
      // Stone cracks & glowing core rune
      ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.fillRect(cx - 14, e.y - 22 + bob, 12, 2); ctx.fillRect(cx + 6, e.y - 16 + bob, 10, 2);
      ctx.fillStyle = t.golemEye; ctx.fillRect(cx - 4, e.y - 21 + bob, 8, 5);
      ctx.fillStyle = '#0f172a'; ctx.fillRect(cx - 20, e.y - 50 + bob, 40, 14);
      ctx.fillStyle = '#94a3b8'; ctx.fillRect(cx - 18, e.y - 48 + bob, 36, 10);
      ctx.fillStyle = '#cbd5e1'; ctx.fillRect(cx - 16, e.y - 46 + bob, 32, 3);
      // Glowing visor eye
      ctx.fillStyle = hurt ? '#fff' : t.golemEye; ctx.fillRect(cx + d * 4 - 8, e.y - 34 + bob, 16, 6);
    } else if (e.type === 'boss_slime') {
      const sq = Math.sin(tm * (moving ? 8 : 3.8)) * (moving ? 0.1 : 0.05) + (hurt ? -0.14 : 0);
      const sx = 1 + sq, sy = 1 - sq;
      ctx.fillStyle = 'rgba(0,0,0,0.34)'; ctx.beginPath(); ctx.ellipse(cx, e.y, 38 * sx, 6, 0, 0, 6.283); ctx.fill();
      ctx.save(); ctx.translate(cx, e.y); ctx.scale(sx, sy);
      ctx.fillStyle = '#052e16';
      ctx.beginPath(); ctx.arc(0, -24, 36, Math.PI, 0); ctx.lineTo(37, 0); ctx.lineTo(-37, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#15803d';
      ctx.beginPath(); ctx.arc(0, -24, 34, Math.PI, 0); ctx.lineTo(35, -1); ctx.lineTo(-35, -1); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#22c55e'; ctx.beginPath(); ctx.arc(-4, -26, 26, Math.PI, 0); ctx.fill();
      ctx.fillStyle = '#4ade80'; ctx.fillRect(-18, -44, 16, 9);
      ctx.fillStyle = '#bbf7d0'; ctx.beginPath(); ctx.arc(-14, -14, 5, 0, 6.283); ctx.arc(16, -22, 4, 0, 6.283); ctx.fill();
      // Royal Crown
      ctx.fillStyle = '#78350f';
      ctx.beginPath(); ctx.moveTo(-20, -51); ctx.lineTo(-13, -70); ctx.lineTo(0, -59); ctx.lineTo(13, -70); ctx.lineTo(20, -51); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#facc15';
      ctx.beginPath(); ctx.moveTo(-18, -52); ctx.lineTo(-12, -68); ctx.lineTo(0, -58); ctx.lineTo(12, -68); ctx.lineTo(18, -52); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ef4444'; ctx.fillRect(-2, -57, 4, 4);
      ctx.fillStyle = '#38bdf8'; ctx.fillRect(-13, -57, 3, 3); ctx.fillRect(10, -57, 3, 3);
      // Glossy inner bubble cluster
      ctx.fillStyle = 'rgba(255,255,255,0.32)'; ctx.beginPath(); ctx.arc(14, -10, 4, 0, 6.283); ctx.arc(-20, -18, 3, 0, 6.283); ctx.fill();
      // Eyes
      ctx.fillStyle = '#0f172a'; ctx.fillRect(d * 8 - 10, -26, 7, blink ? 2 : 7); ctx.fillRect(d * 8 + 4, -26, 7, blink ? 2 : 7);
      ctx.restore();
    } else if (e.type === 'boss_magma') {
      const bob = Math.sin(tm * 3.6) * 2.5;
      const leg = moving ? Math.sin(tm * 6) * 5 : 0;
      const fistBob = Math.sin(tm * 5.2) * 6;
      const hot = e.tele > 0 || (e.bossPhase || 1) >= 2;
      ctx.fillStyle = 'rgba(0,0,0,0.38)'; ctx.beginPath(); ctx.ellipse(cx, e.y, 40, 6, 0, 0, 6.283); ctx.fill();
      // FIXED: Grounded molten legs reaching flush to e.y!
      ctx.fillStyle = '#1c1917'; ctx.fillRect(cx - 28 + leg, e.y - 12, 22, 12); ctx.fillRect(cx + 6 - leg, e.y - 12, 22, 12);
      ctx.fillStyle = '#7c2d12'; ctx.fillRect(cx - 26 + leg, e.y - 10, 18, 10); ctx.fillRect(cx + 8 - leg, e.y - 10, 18, 10);
      // Body
      ctx.fillStyle = '#1c1917'; ctx.fillRect(cx - 36, e.y - 66 + bob, 72, 58);
      ctx.fillStyle = '#292524'; ctx.fillRect(cx - 34, e.y - 64 + bob, 68, 54);
      ctx.fillStyle = '#ea580c'; ctx.fillRect(cx - 26, e.y - 56 + bob, 52, 16);
      ctx.fillStyle = hot ? '#fef08a' : '#f97316'; ctx.fillRect(cx - 4, e.y - 40 + bob, 8, 28); ctx.fillRect(cx - 24, e.y - 24 + bob, 48, 6);
      ctx.fillStyle = '#facc15'; ctx.fillRect(cx + d * 6 - 14, e.y - 50 + bob, 28, 7);
      // Shoulder magma vents & chest crack lines
      ctx.fillStyle = '#1c1917'; ctx.fillRect(cx - 38, e.y - 68 + bob, 14, 10); ctx.fillRect(cx + 24, e.y - 68 + bob, 14, 10);
      ctx.fillStyle = hot ? '#fef08a' : '#f97316'; ctx.fillRect(cx - 34, e.y - 66 + bob, 6, 4); ctx.fillRect(cx + 28, e.y - 66 + bob, 6, 4);
      ctx.fillStyle = '#1c1917'; ctx.fillRect(cx - 20, e.y - 34 + bob, 10, 3); ctx.fillRect(cx + 10, e.y - 34 + bob, 10, 3);
      // Fists
      ctx.fillStyle = '#1c1917'; ctx.fillRect(cx - 48, e.y - 48 + fistBob, 18, 34); ctx.fillRect(cx + 30, e.y - 48 - fistBob, 18, 34);
      ctx.fillStyle = '#7c2d12'; ctx.fillRect(cx - 46, e.y - 46 + fistBob, 14, 30); ctx.fillRect(cx + 32, e.y - 46 - fistBob, 14, 30);
      ctx.fillStyle = hot ? '#fef08a' : '#fb923c'; ctx.fillRect(cx - 46, e.y - 20 + fistBob, 14, 6); ctx.fillRect(cx + 32, e.y - 20 - fistBob, 14, 6);
    } else if (e.type === 'boss_frost') {
      const bob = Math.sin(tm * 3.8) * 2.5;
      const leg = moving ? Math.sin(tm * 6.5) * 4 : 0;
      ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(cx, e.y, 38, 6, 0, 0, 6.283); ctx.fill();
      // Legs grounded flush on e.y
      ctx.fillStyle = '#0c4a6e'; ctx.fillRect(cx - 32 + leg, e.y - 26, 22, 26); ctx.fillRect(cx + 10 - leg, e.y - 26, 22, 26);
      ctx.fillStyle = '#e0f2fe'; ctx.fillRect(cx - 30 + leg, e.y - 24, 18, 24); ctx.fillRect(cx + 12 - leg, e.y - 24, 18, 24);
      // Yeti body
      ctx.fillStyle = '#0c4a6e'; ctx.beginPath(); ctx.ellipse(cx, e.y - 34 + bob, 38, 32, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#e0f2fe'; ctx.beginPath(); ctx.ellipse(cx, e.y - 34 + bob, 36, 30, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#0284c7'; ctx.fillRect(cx - 20, e.y - 48 + bob, 40, 18);
      // Fluffy fur tufts & icy brow ridge
      ctx.fillStyle = '#bae6fd'; ctx.fillRect(cx - 34, e.y - 38 + bob, 10, 6); ctx.fillRect(cx + 24, e.y - 38 + bob, 10, 6);
      ctx.fillStyle = '#0f172a'; ctx.fillRect(cx - 18, e.y - 49 + bob, 36, 4);
      // Claws grounded on e.y
      ctx.fillStyle = '#38bdf8'; ctx.fillRect(cx - 30 + leg, e.y - 4, 4, 4); ctx.fillRect(cx - 22 + leg, e.y - 4, 4, 4);
      ctx.fillRect(cx + 14 - leg, e.y - 4, 4, 4); ctx.fillRect(cx + 22 - leg, e.y - 4, 4, 4);
      // Horns
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath(); ctx.moveTo(cx - 22, e.y - 54 + bob); ctx.lineTo(cx - 38, e.y - 78 + bob); ctx.lineTo(cx - 10, e.y - 56 + bob); ctx.fill();
      ctx.beginPath(); ctx.moveTo(cx + 22, e.y - 54 + bob); ctx.lineTo(cx + 38, e.y - 78 + bob); ctx.lineTo(cx + 10, e.y - 56 + bob); ctx.fill();
      ctx.fillStyle = '#bae6fd';
      ctx.beginPath(); ctx.moveTo(cx - 20, e.y - 55 + bob); ctx.lineTo(cx - 32, e.y - 72 + bob); ctx.lineTo(cx - 14, e.y - 56 + bob); ctx.fill();
      ctx.beginPath(); ctx.moveTo(cx + 20, e.y - 55 + bob); ctx.lineTo(cx + 32, e.y - 72 + bob); ctx.lineTo(cx + 14, e.y - 56 + bob); ctx.fill();
      // Eyes
      ctx.fillStyle = '#fff'; ctx.fillRect(cx + d * 5 - 12, e.y - 44 + bob, 8, 8); ctx.fillRect(cx + d * 5 + 4, e.y - 44 + bob, 8, 8);
      ctx.fillStyle = '#0f172a'; ctx.fillRect(cx + d * 6 - 10, e.y - 42 + bob, 4, 4); ctx.fillRect(cx + d * 6 + 6, e.y - 42 + bob, 4, 4);
      if (e.tele > 0) { ctx.fillStyle = '#0f172a'; ctx.fillRect(cx - 10, e.y - 31 + bob, 20, 7); }
    } else if (e.type === 'boss_alien') {
      const cy = top + e.h / 2 + Math.sin(tm * 3.5) * 4;
      const bx = cx - 28, by = cy + 20;
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < 4; c++) {
          ctx.fillStyle = (r + c) % 2 === 0 ? '#f8fafc' : '#0f172a';
          ctx.fillRect(bx + c * 14, by + r * 7, 14, 7);
        }
      }
      ctx.fillStyle = '#1e293b'; ctx.beginPath(); ctx.ellipse(cx, cy + 12, 36, 12, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#64748b'; ctx.beginPath(); ctx.ellipse(cx, cy + 12, 34, 10, 0, 0, 6.283); ctx.fill();
      // Animated saucer chase lights
      const li = Math.floor(tm * 6) % 3;
      ctx.fillStyle = li === 0 ? '#fef08a' : '#4ade80'; ctx.fillRect(cx - 20, cy + 10, 6, 4);
      ctx.fillStyle = li === 1 ? '#fef08a' : '#4ade80'; ctx.fillRect(cx - 3, cy + 11, 6, 4);
      ctx.fillStyle = li === 2 ? '#fef08a' : '#4ade80'; ctx.fillRect(cx + 14, cy + 10, 6, 4);
      ctx.fillStyle = '#22c55e'; ctx.fillRect(cx - 12, cy - 4, 24, 14);
      ctx.fillStyle = '#14532d'; ctx.beginPath(); ctx.ellipse(cx, cy - 16, 22, 24, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#4ade80'; ctx.beginPath(); ctx.ellipse(cx, cy - 16, 20, 22, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#86efac'; ctx.beginPath(); ctx.ellipse(cx - 6, cy - 26, 9, 5, -0.3, 0, 6.283); ctx.fill();
      // Swaying antennae
      const aw = Math.sin(tm * 5) * 3;
      ctx.strokeStyle = '#15803d'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(cx - 8, cy - 34); ctx.lineTo(cx - 16 + aw, cy - 48); ctx.moveTo(cx + 8, cy - 34); ctx.lineTo(cx + 16 - aw, cy - 48); ctx.stroke();
      ctx.fillStyle = e.tele > 0 ? '#ef4444' : '#fde047';
      ctx.beginPath(); ctx.arc(cx - 16 + aw, cy - 49, 3.8, 0, 6.283); ctx.arc(cx + 16 - aw, cy - 49, 3.8, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.beginPath(); ctx.ellipse(cx + d * 3 - 8, cy - 18, 5, 7, 0.2, 0, 6.283); ctx.fill();
      ctx.beginPath(); ctx.ellipse(cx + d * 3 + 8, cy - 18, 5, 7, -0.2, 0, 6.283); ctx.fill();
      ctx.strokeStyle = '#facc15'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cx + d * 3 + 8, cy - 18, 8, 0, 6.283); ctx.stroke();
      ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(cx - 6, cy - 6); ctx.quadraticCurveTo(cx + 2, cy - 2, cx + 10, cy - 7); ctx.stroke();
    } else if (e.type === 'boss_knight') {
      drawKnight(e, cx);
    } else if (SkywardEngine.enemyRegistry[e.type].kit) {
      drawKit(e, cx, top + e.h / 2);
    } else if (e.type === 'boss_dragon') {
      const cy = top + e.h / 2 + Math.sin(tm * 3.5) * 4;
      const flap = Math.sin(tm * 8.5) * 18;
      const tailWag = Math.sin(tm * 5.2) * 10;
      ctx.strokeStyle = '#450a0a'; ctx.lineWidth = 11; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(cx - d * 24, cy + 8); ctx.quadraticCurveTo(cx - d * 54, cy + 20 + tailWag, cx - d * 72, cy + 2 - tailWag); ctx.stroke();
      ctx.strokeStyle = '#7f1d1d'; ctx.lineWidth = 8;
      ctx.beginPath(); ctx.moveTo(cx - d * 24, cy + 8); ctx.quadraticCurveTo(cx - d * 54, cy + 20 + tailWag, cx - d * 72, cy + 2 - tailWag); ctx.stroke();
      ctx.fillStyle = '#fde047';
      ctx.beginPath(); ctx.moveTo(cx - d * 70, cy + 2 - tailWag); ctx.lineTo(cx - d * 82, cy - 6 - tailWag); ctx.lineTo(cx - d * 74, cy + 10 - tailWag); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#7f1d1d';
      ctx.beginPath(); ctx.moveTo(cx - d * 4, cy - 6); ctx.lineTo(cx - d * 54, cy - 54 + flap); ctx.lineTo(cx - d * 68, cy - 12 + flap * 0.6); ctx.lineTo(cx - d * 36, cy + 8 + flap * 0.3); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#450a0a'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(cx - d * 4, cy - 6); ctx.lineTo(cx - d * 54, cy - 54 + flap); ctx.moveTo(cx - d * 4, cy - 6); ctx.lineTo(cx - d * 52, cy - 28 + flap * 0.8); ctx.stroke();
      ctx.fillStyle = '#450a0a'; ctx.beginPath(); ctx.ellipse(cx, cy + 4, 36, 24, -d * 0.15, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#991b1b'; ctx.beginPath(); ctx.ellipse(cx, cy + 4, 34, 22, -d * 0.15, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#f59e0b';
      for (let i = -2; i <= 2; i++) ctx.fillRect(cx + i * 9 - 4, cy + 14, 7, 8);
      // Dorsal back spines
      ctx.fillStyle = '#fde047';
      for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.moveTo(cx + i * 14 - 4, cy - 16); ctx.lineTo(cx + i * 14, cy - 26); ctx.lineTo(cx + i * 14 + 4, cy - 16); ctx.fill(); }
      ctx.fillStyle = (e.bossPhase || 1) >= 3 || e.tele > 0 ? '#fef08a' : '#fb923c';
      ctx.beginPath(); ctx.arc(cx + d * 14, cy + 4, 7 + (e.bossPhase || 1) + Math.sin(tm * 8) * 1.2, 0, 6.283); ctx.fill();
      const hx = cx + d * 38, hy = cy - 20 + Math.sin(tm * 4.5) * 4;
      ctx.strokeStyle = '#b91c1c'; ctx.lineWidth = 16;
      ctx.beginPath(); ctx.moveTo(cx + d * 18, cy - 2); ctx.quadraticCurveTo(cx + d * 28, cy - 22, hx, hy); ctx.stroke();
      ctx.fillStyle = '#450a0a'; ctx.beginPath(); ctx.ellipse(hx + d * 8, hy, 20, 14, d * 0.1, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#dc2626'; ctx.beginPath(); ctx.ellipse(hx + d * 8, hy, 18, 12, d * 0.1, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#991b1b'; ctx.fillRect(hx + d * 10 - (d < 0 ? 18 : 0), hy + (e.tele > 0 ? 5 : 2), 18, 8);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.moveTo(hx + d * 16, hy + 2); ctx.lineTo(hx + d * 19, hy + 10); ctx.lineTo(hx + d * 22, hy + 2); ctx.fill();
      ctx.fillStyle = '#fde047';
      ctx.beginPath(); ctx.moveTo(hx - d * 2, hy - 8); ctx.lineTo(hx - d * 20, hy - 28); ctx.lineTo(hx + d * 4, hy - 10); ctx.fill();
      ctx.fillStyle = '#fef08a'; ctx.fillRect(hx + d * 6 - 3, hy - 6, 7, 5);
      ctx.fillStyle = '#dc2626';
      ctx.beginPath(); ctx.moveTo(cx + d * 4, cy - 4); ctx.lineTo(cx - d * 38, cy - 46 - flap * 0.7); ctx.lineTo(cx - d * 52, cy - 2 - flap * 0.5); ctx.lineTo(cx - d * 22, cy + 12 - flap * 0.2); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#7f1d1d'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(cx + d * 4, cy - 4); ctx.lineTo(cx - d * 38, cy - 46 - flap * 0.7); ctx.moveTo(cx + d * 4, cy - 4); ctx.lineTo(cx - d * 36, cy - 18 - flap * 0.5); ctx.stroke();
      ctx.fillStyle = '#450a0a'; ctx.fillRect(cx - 18, cy + 20, 8, 12); ctx.fillRect(cx + 10, cy + 20, 8, 12);
    }

    if (e.state === 'swing' || e.state === 'stab' || e.state === 'beam' || e.state === 'summon') {
      ctx.strokeStyle = '#e879f9'; ctx.globalAlpha = 0.4 + 0.3 * Math.sin(frameTime * 30); ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(cx, top + e.h / 2, e.h * 0.7, 0, 6.283); ctx.stroke(); ctx.globalAlpha = 1;
    }
    if (e.isBoss && (e.bossPhase || 1) >= 2) {
      const cyA = top + e.h / 2;
      const pulseA = Math.sin(frameTime * 12) * 5;
      ctx.strokeStyle = e.bossPhase >= 4 ? '#ef4444' : e.bossPhase === 3 ? '#fde047' : '#fb923c';
      ctx.lineWidth = e.bossPhase >= 3 ? 3.5 : 2.5;
      ctx.globalAlpha = 0.65;
      ctx.beginPath(); ctx.arc(cx, cyA, Math.max(e.w, e.h) * 0.62 + pulseA, 0, 6.283); ctx.stroke();
      ctx.globalAlpha = 1;
    }
    if (e.elite && !e.isBoss && !e.miniRender) {
      ctx.strokeStyle = '#fde047'; ctx.lineWidth = 2; ctx.globalAlpha = 0.75;
      ctx.beginPath(); ctx.arc(cx, top + e.h / 2, Math.max(e.w, e.h) * 0.56, 0, 6.283); ctx.stroke();
      ctx.globalAlpha = 1; ctx.fillStyle = '#facc15';
      ctx.beginPath(); ctx.moveTo(cx - 7, top - 2); ctx.lineTo(cx - 4, top - 9); ctx.lineTo(cx, top - 4); ctx.lineTo(cx + 4, top - 9); ctx.lineTo(cx + 7, top - 2); ctx.closePath(); ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (e.stunTimer > 0 && !e.miniRender) {
      const starY = top - (e.type === 'boss_knight' ? 32 : 16), stT = frameTime * 9;
      ctx.fillStyle = '#fde047';
      for (let i = 0; i < 3; i++) { const a = stT + (i * Math.PI * 2) / 3; ctx.fillRect(cx + Math.cos(a) * 14 - 2.5, starY + Math.sin(a) * 4 - 2.5, 5, 5); }
    }
    if (!e.isBoss && !e.miniRender && e.hp < e.maxHp && e.maxHp > 1) {
      const bw = Math.max(28, e.w - 4), bx = cx - bw / 2, by = top - (e.elite ? 15 : 10);
      ctx.fillStyle = 'rgba(15,23,42,0.8)'; ctx.fillRect(bx, by, bw, 5);
      const pct = Math.max(0, e.hp / e.maxHp);
      ctx.fillStyle = pct > 0.5 ? '#4ade80' : pct > 0.25 ? '#fbbf24' : '#ef4444';
      ctx.fillRect(bx + 1, by + 1, (bw - 2) * pct, 3);
    }
  }

  function drawPlayer() {
    for (const img of player.afterimages) { ctx.globalAlpha = img.life * 2.1; ctx.fillStyle = '#38bdf8'; ctx.fillRect(img.x, img.y, player.w, player.h); }
    ctx.globalAlpha = 1;
    if (player.invuln > 0 && Math.floor(player.invuln * 14) % 2 === 0) return;

    const cx = player.x + player.w / 2, bot = player.y + player.h;
    ctx.save(); ctx.translate(cx, bot); ctx.scale(player.squashX, player.squashY);

    const scarfWave = Math.sin(player.animTime * 10) * 3.5;
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath(); ctx.moveTo(-player.facing * 4, -22); ctx.lineTo(-player.facing * 22, -16 + scarfWave); ctx.lineTo(-player.facing * 18, -10 + scarfWave * 0.5); ctx.lineTo(-player.facing * 4, -15); ctx.closePath(); ctx.fill();

    const runSwing = (player.onGround && Math.abs(player.vx) > 20) ? Math.sin(player.animTime * 15) * 5 : 0;
    ctx.fillStyle = '#1e293b'; ctx.fillRect(-9 + runSwing, -7, 8, 7); ctx.fillRect(1 - runSwing, -7, 8, 7);
    ctx.fillStyle = '#0284c7'; ctx.fillRect(-12, -26, 24, 20);
    ctx.fillStyle = '#92400e'; ctx.fillRect(-12, -12, 24, 4);
    ctx.fillStyle = '#fde047'; ctx.fillRect(-3, -12, 6, 4);
    ctx.fillStyle = '#fde68a'; ctx.fillRect(-11, -39, 22, 15);
    ctx.fillStyle = '#f59e0b'; ctx.beginPath(); ctx.arc(0, -34, 11.5, Math.PI, 0); ctx.fill();
    ctx.fillStyle = '#ea580c'; ctx.fillRect(player.facing > 0 ? -2 : -14, -36, 16, 4);
    ctx.fillStyle = '#0f172a'; const ex = player.facing * 4;
    ctx.fillRect(ex - 4, -32, 4, 4); ctx.fillRect(ex + 3, -32, 4, 4);

    if ((player.shield || 0) > 0) {
      ctx.strokeStyle = '#7dd3fc'; ctx.lineWidth = 2.5; ctx.globalAlpha = 0.65;
      ctx.beginPath(); ctx.arc(0, -20, 26, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 0.14; ctx.fillStyle = '#38bdf8'; ctx.fill();
    }
    ctx.restore();
  }

  function render() {
    if (!level) return;
    drawBackground();
    ctx.save(); ctx.translate(-Math.round(cam.x) + shakeX, -Math.round(cam.y) + shakeY);

    ctx.fillStyle = level.theme.particleColor;
    for (const a of ambients) { if (a.x < cam.x - 20 || a.x > cam.x + viewW + 20) continue; ctx.fillRect(a.x, a.y, a.r * 2, a.r * 2); }
    drawLiquids();
    for (const p of platforms) { if (p.x + p.w < cam.x - 60 || p.x > cam.x + viewW + 60) continue; drawPlatform(p); }
    const nowSec = frameTime;
    for (const pr of props) { if (pr.x < cam.x - 90 || pr.x > cam.x + viewW + 90) continue; drawProp(pr, nowSec); }

    const cL = cam.x - 40, cR = cam.x + viewW + 40;
    for (const sp of spikes) {
      if (sp.x + sp.w < cL || sp.x > cR) continue;
      const count = Math.floor(sp.w / 16);
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      for (let i = 0; i < count; i++) { const sx = sp.x + i * 16; ctx.moveTo(sx, sp.y); ctx.lineTo(sx + 8, sp.y - sp.h); ctx.lineTo(sx + 16, sp.y); ctx.closePath(); }
      ctx.fill();
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      for (let i = 0; i < count; i++) { const sx = sp.x + i * 16; ctx.moveTo(sx + 4, sp.y - 10); ctx.lineTo(sx + 8, sp.y - sp.h); ctx.lineTo(sx + 12, sp.y - 10); ctx.closePath(); }
      ctx.fill();
    }
    for (const sw of saws) {
      if (sw.baseX + sw.rangeX + sw.r < cL || sw.baseX - sw.rangeX - sw.r > cR) continue;
      ctx.fillStyle = '#1e293b'; ctx.fillRect(sw.baseX - sw.rangeX, sw.y - 3, sw.rangeX * 2, 6);
      ctx.save(); ctx.translate(sw.x, sw.y); ctx.rotate(sw.angle); ctx.fillStyle = '#cbd5e1'; ctx.beginPath();
      for (let i = 0; i < 16; i++) { const r = i % 2 === 0 ? sw.r + 4 : sw.r - 4, a = (i / 16) * Math.PI * 2; i === 0 ? ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r) : ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
      ctx.closePath(); ctx.fill(); ctx.fillStyle = '#ef4444'; ctx.beginPath(); ctx.arc(0, 0, 6, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
    for (const f of flames) {
      if (f.x + 24 < cL || f.x - 24 > cR) continue;
      ctx.fillStyle = '#334155'; ctx.fillRect(f.x - 16, f.y - 8, 32, 8);
      if (f.state === 'warn') { ctx.fillStyle = '#fb923c'; ctx.fillRect(f.x - 10, f.y - 14, 20, 6); }
      else if (f.state === 'erupt') { ctx.fillStyle = '#ef4444'; ctx.fillRect(f.x - 12, f.y - f.h, 24, f.h); ctx.fillStyle = '#fde047'; ctx.fillRect(f.x - 6, f.y - f.h + 8, 12, f.h - 10); }
    }
    for (const d of droppers) {
      if (d.state === 'respawn' || d.x + 24 < cL || d.x - 24 > cR) continue;
      const sx = d.state === 'shake' ? (Math.random() - 0.5) * 4 : 0;
      ctx.fillStyle = level.theme.platTop;
      ctx.beginPath(); ctx.moveTo(d.x - 12 + sx, d.y); ctx.lineTo(d.x + 12 + sx, d.y); ctx.lineTo(d.x + sx, d.y + 34); ctx.closePath(); ctx.fill();
    }
    drawHazards();
    for (const s of springs) {
      if (s.x + s.w < cL || s.x - s.w > cR) continue;
      const sh = s.h - s.compress * 8;
      ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(s.x - 14, s.y); ctx.lineTo(s.x + 14, s.y - sh * 0.5); ctx.lineTo(s.x - 14, s.y - sh); ctx.stroke();
      ctx.fillStyle = '#ef4444'; ctx.fillRect(s.x - s.w / 2, s.y - sh - 8, s.w, 10);
      ctx.fillStyle = '#fde047'; ctx.fillRect(s.x - s.w / 2 + 6, s.y - sh - 6, s.w - 12, 3);
    }
    for (const pz of puzzles) {
      if (Math.max(pz.switchX, pz.gateX + 24) < cL || Math.min(pz.switchX, pz.gateX) > cR) continue;
      if (!pz.solved) {
        ctx.strokeStyle = pz.color; ctx.globalAlpha = 0.28; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(pz.switchX, pz.switchY); ctx.lineTo(pz.gateX + 10, pz.gateY + pz.gateH * 0.4); ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#0f172a'; ctx.fillRect(pz.gateX - 2, pz.gateY - 2, 24, pz.gateH + 4);
        ctx.fillStyle = pz.color;
        for (let gy = pz.gateY + 4; gy < pz.gateY + pz.gateH - 4; gy += 16) ctx.fillRect(pz.gateX + 2, gy, 16, 10);
        ctx.fillStyle = '#ffffff'; ctx.fillRect(pz.gateX + 8, pz.gateY + pz.gateH / 2 - 4, 4, 8);
      }
      const glow = 12 + Math.sin(pz.pulse) * 3;
      ctx.fillStyle = pz.solved ? '#4ade80' : pz.color;
      ctx.globalAlpha = 0.28; ctx.beginPath(); ctx.arc(pz.switchX, pz.switchY, glow + 6, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.moveTo(pz.switchX, pz.switchY - 14);
      ctx.lineTo(pz.switchX + 12, pz.switchY);
      ctx.lineTo(pz.switchX, pz.switchY + 14);
      ctx.lineTo(pz.switchX - 12, pz.switchY);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.fillRect(pz.switchX - 3, pz.switchY - 3, 6, 6);
    }
    for (const cp of checkpoints) {
      if (cp.x + 40 < cL || cp.x - 10 > cR) continue;
      ctx.fillStyle = '#cbd5e1'; ctx.fillRect(cp.x - 3, cp.y - 68, 6, 68);
      ctx.fillStyle = cp.active ? '#22c55e' : '#64748b';
      const wave = Math.sin(cp.wave) * 4;
      ctx.beginPath(); ctx.moveTo(cp.x + 3, cp.y - 64); ctx.lineTo(cp.x + 34, cp.y - 52 + wave); ctx.lineTo(cp.x + 3, cp.y - 38); ctx.closePath(); ctx.fill();
    }

    // Goal Portal (dimmed/locked icon while Boss is alive)
    const gx = level.goal.x, gy = level.goal.y;
    const bossAlive = enemies.some(e => e.isBoss && e.alive);
    if (bossAlive) {
      ctx.strokeStyle = 'rgba(148,163,184,0.5)'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.ellipse(gx + 26, gy + 36, 22, 34, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = 'rgba(15,23,42,0.55)'; ctx.fill();
      ctx.font = '800 18px Inter, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#fca5a5'; ctx.fillText('🔒', gx + 26, gy + 42);
    } else {
      const pulse = Math.sin(performance.now() * 0.004) * 5;
      ctx.fillStyle = '#38bdf8'; ctx.globalAlpha = 0.25; ctx.beginPath(); ctx.arc(gx + 26, gy + 36, 46 + pulse, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fde047'; ctx.globalAlpha = 0.4; ctx.beginPath(); ctx.arc(gx + 26, gy + 36, 30 + pulse * 0.5, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1; ctx.strokeStyle = '#fde047'; ctx.lineWidth = 5; ctx.beginPath(); ctx.ellipse(gx + 26, gy + 36, 22, 34, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = 'rgba(224,242,254,0.72)'; ctx.beginPath(); ctx.ellipse(gx + 26, gy + 36, 16, 28, 0, 0, Math.PI * 2); ctx.fill();
    }

    for (const h of hearts) {
      if (h.collected || h.x < cL || h.x > cR) continue; const hy = h.y + Math.sin(h.bob) * 5;
      ctx.fillStyle = '#ef4444'; ctx.beginPath(); ctx.moveTo(h.x, hy + 8); ctx.bezierCurveTo(h.x - 14, hy - 2, h.x - 14, hy - 14, h.x, hy - 5); ctx.bezierCurveTo(h.x + 14, hy - 14, h.x + 14, hy - 2, h.x, hy + 8); ctx.fill();
    }
    for (const c of coins) {
      if (c.collected || c.x < cL || c.x > cR) continue;
      const rx = Math.max(3.5, Math.abs(Math.cos(c.phase * 0.9)) * 10);
      ctx.fillStyle = '#f59e0b'; ctx.beginPath(); ctx.ellipse(c.x, c.y, rx, 10.5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fef08a'; ctx.beginPath(); ctx.ellipse(c.x, c.y, rx * 0.65, 7, 0, 0, Math.PI * 2); ctx.fill();
      if (Math.sin(c.phase * 0.7) > 0.96) { ctx.fillStyle = '#fff'; ctx.fillRect(c.x - 1, c.y - 15, 2, 8); ctx.fillRect(c.x - 5, c.y - 12, 10, 2); }
    }
    for (const e of enemies) { if (e.x + e.w < cam.x - 60 || e.x > cam.x + viewW + 60) continue; drawEnemy(e); }
    for (const sw of shockwaves) { if (sw.x < cL || sw.x > cR) continue; ctx.fillStyle = '#38bdf8'; ctx.beginPath(); ctx.moveTo(sw.x - 10, sw.y); ctx.lineTo(sw.x, sw.y - 22); ctx.lineTo(sw.x + 10, sw.y); ctx.closePath(); ctx.fill(); }
    for (const pr of projectiles) {
      if (pr.x + pr.r < cL || pr.x - pr.r > cR) continue;
      if (pr.shape === 'slash') {
        ctx.strokeStyle = pr.color || '#a855f7'; ctx.lineWidth = 6;
        ctx.beginPath(); ctx.arc(pr.x, pr.y, pr.r + 4, -Math.PI * 0.45, Math.PI * 0.45, pr.vx < 0); ctx.stroke();
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(pr.x, pr.y, pr.r + 2, -Math.PI * 0.35, Math.PI * 0.35, pr.vx < 0); ctx.stroke();
      } else if (pr.shape === 'chess') {
        ctx.fillStyle = '#0f172a'; ctx.fillRect(pr.x - pr.r, pr.y - pr.r, pr.r * 2, pr.r * 2);
        ctx.fillStyle = pr.color || '#4ade80'; ctx.fillRect(pr.x - pr.r + 2, pr.y - pr.r + 2, pr.r * 2 - 4, pr.r * 2 - 4);
        ctx.fillStyle = '#0f172a'; ctx.fillRect(pr.x - 3, pr.y - 3, 6, 6);
      } else {
        ctx.globalAlpha = 0.25; ctx.fillStyle = pr.color || '#fb923c'; ctx.beginPath(); ctx.arc(pr.x, pr.y, pr.r + 9 + Math.sin(performance.now() * 0.02) * 2, 0, 6.3); ctx.fill(); ctx.globalAlpha = 1;
        ctx.fillStyle = pr.color || '#fb923c'; ctx.beginPath(); ctx.arc(pr.x, pr.y, pr.r + 3, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#fef08a'; ctx.beginPath(); ctx.arc(pr.x, pr.y, pr.r - 1, 0, Math.PI * 2); ctx.fill();
      }
    }

    if (player) drawPlayer();

    for (const bm of beams) {
      const a = Math.max(0, bm.life / bm.maxLife);
      if (bm.hurt && bm.maxLife - bm.life < bm.arm) { ctx.globalAlpha = 0.3 + 0.25 * Math.sin(frameTime * 30); ctx.fillStyle = bm.color; ctx.fillRect(bm.x - 3, cam.y - 20, 6, viewH + 40); ctx.globalAlpha = 1; continue; }
      ctx.globalAlpha = a * 0.55; ctx.fillStyle = bm.color;
      ctx.fillRect(bm.x - bm.width / 2, cam.y - 20, bm.width, viewH + 40);
      ctx.globalAlpha = a * 0.85; ctx.fillStyle = '#ffffff';
      ctx.fillRect(bm.x - bm.width * 0.2, cam.y - 20, bm.width * 0.4, viewH + 40);
    }
    for (const rg of rings) {
      ctx.globalAlpha = Math.max(0, rg.life / rg.maxLife);
      ctx.strokeStyle = rg.color; ctx.lineWidth = rg.lineWidth;
      ctx.beginPath(); ctx.arc(rg.x, rg.y, rg.r, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    for (const pt of particles) { ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife); ctx.fillStyle = pt.color; ctx.fillRect(pt.x - pt.size, pt.y - pt.size, pt.size * 2, pt.size * 2); }
    ctx.textAlign = 'center'; ctx.font = '800 13px Inter, sans-serif';
    for (const pp of popups) { ctx.globalAlpha = Math.max(0, pp.life / pp.maxLife); ctx.fillStyle = '#0f172a'; ctx.fillText(pp.text, pp.x + 1, pp.y + 1); ctx.fillStyle = pp.color; ctx.fillText(pp.text, pp.x, pp.y); }
    ctx.globalAlpha = 1; ctx.restore();
  }

  function loop(ts) {
    if (!lastTime) lastTime = ts;
    frameTime = ts * 0.001;
    const dt = Math.min(0.035, Math.max(0.001, (ts - lastTime) / 1000));
    lastTime = ts; update(dt); render();
    rafId = requestAnimationFrame(loop);
  }

  // =========================================================================
  // CONTROLS & EVENTS
  // =========================================================================
  window.addEventListener('keydown', (e) => {
    const code = e.code;
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(code)) e.preventDefault();
    AudioSys.unlock();
    if (code === 'KeyM') { AudioSys.setMuted(!AudioSys.isMuted()); return; }
    if (cutscene.active && (code === 'Space' || code === 'Enter' || code === 'Escape')) { endCutscene(); return; }
    if (code === 'KeyP' || code === 'Escape') {
      if (gameMode === 'playing') { gameMode = 'paused'; setOverlay('pause'); }
      else if (gameMode === 'paused') { gameMode = 'playing'; setOverlay('none'); }
      return;
    }
    if (code === 'KeyR' && (gameMode === 'playing' || gameMode === 'paused')) { startGame(currentLevelIndex); return; }
    if (code === 'ArrowLeft' || code === 'KeyA') keys.left = true;
    if (code === 'ArrowRight' || code === 'KeyD') keys.right = true;
    if (code === 'ArrowDown' || code === 'KeyS') keys.downHeld = true;
    if (code === 'Space' || code === 'ArrowUp' || code === 'KeyW') { if (!keys.jumpHeld) keys.jumpPressed = true; keys.jumpHeld = true; }
    if (code === 'ShiftLeft' || code === 'ShiftRight' || code === 'KeyX' || code === 'KeyK') keys.dashPressed = true;
  });
  window.addEventListener('keyup', (e) => {
    const code = e.code;
    if (code === 'ArrowLeft' || code === 'KeyA') keys.left = false;
    if (code === 'ArrowRight' || code === 'KeyD') keys.right = false;
    if (code === 'ArrowDown' || code === 'KeyS') keys.downHeld = false;
    if (code === 'Space' || code === 'ArrowUp' || code === 'KeyW') keys.jumpHeld = false;
  });

  function bindTouch(id, onDown, onUp) {
    const el = document.getElementById(id); if (!el) return;
    const activeIds = new Set();
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); AudioSys.unlock(); try { el.setPointerCapture(e.pointerId); } catch (_) {} activeIds.add(e.pointerId); el.classList.add('pressed'); onDown(); });
    const release = (e) => { e.preventDefault(); activeIds.delete(e.pointerId); if (activeIds.size === 0) { el.classList.remove('pressed'); if (onUp) onUp(); } };
    el.addEventListener('pointerup', release); el.addEventListener('pointercancel', release); el.addEventListener('lostpointercapture', release);
  }
  bindTouch('t-left', () => { keys.left = true; }, () => { keys.left = false; });
  bindTouch('t-down', () => { keys.downHeld = true; }, () => { keys.downHeld = false; });
  bindTouch('t-right', () => { keys.right = true; }, () => { keys.right = false; });
  bindTouch('t-jump', () => { keys.jumpPressed = true; keys.jumpHeld = true; }, () => { keys.jumpHeld = false; });
  bindTouch('t-dash', () => { keys.dashPressed = true; }, () => {});

  cutsceneCard.addEventListener('click', () => { if (cutscene.active) endCutscene(); });
  btnStart.addEventListener('click', () => startGame(selectedLevel));
  document.getElementById('btn-open-shop').addEventListener('click', () => { AudioSys.unlock(); openShop('title'); });
  document.getElementById('btn-complete-shop').addEventListener('click', () => { AudioSys.unlock(); openShop('complete'); });
  document.getElementById('btn-go-shop').addEventListener('click', () => { AudioSys.unlock(); openShop('gameover'); });
  document.getElementById('btn-close-shop').addEventListener('click', () => {
    if (shopReturnMode === 'title') { renderLevelMenu(); setOverlay('title'); }
    else if (shopReturnMode === 'complete') setOverlay('complete');
    else setOverlay('gameover');
  });
  document.getElementById('btn-mute').addEventListener('click', () => { AudioSys.unlock(); AudioSys.setMuted(!AudioSys.isMuted()); });
  document.getElementById('btn-restart').addEventListener('click', () => { if (gameMode !== 'title') startGame(currentLevelIndex); });
  document.getElementById('btn-pause').addEventListener('click', () => { if (gameMode === 'playing') { gameMode = 'paused'; setOverlay('pause'); } else if (gameMode === 'paused') { gameMode = 'playing'; setOverlay('none'); } });
  document.getElementById('btn-resume').addEventListener('click', () => { gameMode = 'playing'; setOverlay('none'); });
  document.getElementById('btn-pause-restart').addEventListener('click', () => startGame(currentLevelIndex));
  document.getElementById('btn-pause-menu').addEventListener('click', () => { gameMode = 'title'; renderLevelMenu(); setOverlay('title'); });
  document.getElementById('btn-next-level').addEventListener('click', () => startGame(currentLevelIndex < TOTAL_LEVELS - 1 ? currentLevelIndex + 1 : 0));
  document.getElementById('btn-complete-replay').addEventListener('click', () => startGame(currentLevelIndex));
  document.getElementById('btn-complete-menu').addEventListener('click', () => { gameMode = 'title'; renderLevelMenu(); setOverlay('title'); });
  document.getElementById('btn-retry').addEventListener('click', () => startGame(currentLevelIndex));
  document.getElementById('btn-go-menu').addEventListener('click', () => { gameMode = 'title'; renderLevelMenu(); setOverlay('title'); });

  window.addEventListener('blur', clearInputs);
  window.addEventListener('resize', resizeCanvas);
  window.addEventListener('load', () => {
    resizeCanvas(); loadLevel(0); renderLevelMenu(); updateMuteIcon(); setOverlay('title');
    if (rafId) cancelAnimationFrame(rafId); lastTime = 0; rafId = requestAnimationFrame(loop);
  });
})();
