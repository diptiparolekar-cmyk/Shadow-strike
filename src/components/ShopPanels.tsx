import React, { useState } from 'react';
import {
  CHARACTERS,
  CHARACTER_MAP,
  CHARACTER_SKINS,
  RARITY_COLORS,
  UPGRADE_PERKS,
  WEAPONS,
  WEAPON_CATEGORIES,
  WEAPON_MAP,
  WEAPON_SKINS,
  getEffectiveWeaponStats,
  getWeaponUpgradeCost,
  type WeaponCategory,
} from '../shared/catalog.ts';
import type { PlayerProfile } from '../shared/protocol.ts';
import { PreviewCanvas } from '../game/PreviewCanvas.tsx';

function StatBar({ label, value, max, display }: { label: string; value: number; max: number; display: string }) {
  return (
    <div className="space-y-0.5">
      <div className="flex justify-between text-[11px]">
        <span className="text-slate-400">{label}</span>
        <span className="font-mono-num text-white">{display}</span>
      </div>
      <div className="h-1.5 bg-slate-800 rounded overflow-hidden">
        <div
          className="h-full bg-sky-400"
          style={{ width: `${Math.max(4, Math.min(100, (value / max) * 100))}%` }}
        />
      </div>
    </div>
  );
}

interface ShopProps {
  profile: PlayerProfile;
  busy: boolean;
  onBuyWeapon: (id: string) => void;
  onUpgradeWeapon: (id: string) => void;
  onBuyCharacter: (id: string) => void;
  onBuySkin: (id: string) => void;
  onEquipLoadout: (opts: {
    primary?: string;
    secondary?: string;
    characterId?: string;
    weaponSkinId?: string;
    characterSkinId?: string;
  }) => void;
}

export const LoadoutPanel: React.FC<ShopProps> = ({ profile, onEquipLoadout }) => {
  const ownedPrimary = profile.ownedWeapons.filter((id) => WEAPON_MAP[id] && WEAPON_MAP[id].category !== 'pistol');
  const ownedPistols = profile.ownedWeapons.filter((id) => WEAPON_MAP[id]?.category === 'pistol');
  const ownedWSkins = profile.ownedSkins.filter((id) => WEAPON_SKINS.some((s) => s.id === id));
  const ownedCSkins = profile.ownedSkins.filter((id) => CHARACTER_SKINS.some((s) => s.id === id));

  return (
    <div className="h-full grid grid-cols-1 md:grid-cols-12 gap-3 overflow-y-auto tactical-scroll pr-1">
      <div className="md:col-span-5 rounded-lg bg-[#14181f]/90 border border-slate-700/70 relative overflow-hidden min-h-[260px]">
        <PreviewCanvas
          mode="character"
          characterId={profile.equippedCharacter}
          characterSkinId={profile.equippedCharacterSkin}
          weaponId={profile.equippedPrimary}
          weaponSkinId={profile.equippedWeaponSkin}
        />
        <div className="absolute bottom-2 left-3 text-xs text-slate-300 pointer-events-none">
          <div className="font-display font-bold text-white">{CHARACTER_MAP[profile.equippedCharacter]?.name}</div>
          <div className="text-[11px] text-slate-400">Drag to rotate 360°</div>
        </div>
      </div>

      <div className="md:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3 content-start">
        <div className="p-3.5 rounded-lg bg-[#14181f]/95 border border-slate-700/80 space-y-2">
          <label className="block text-xs text-slate-400">Primary Weapon</label>
          <select
            value={profile.equippedPrimary}
            onChange={(e) => onEquipLoadout({ primary: e.target.value })}
            className="w-full px-3 py-2 rounded bg-[#0b0d10] border border-slate-600 text-sm text-white"
          >
            {ownedPrimary.map((id) => (
              <option key={id} value={id}>
                {WEAPON_MAP[id].name} (Lv.{profile.weaponLevels[id] || 1})
              </option>
            ))}
          </select>
        </div>

        <div className="p-3.5 rounded-lg bg-[#14181f]/95 border border-slate-700/80 space-y-2">
          <label className="block text-xs text-slate-400">Secondary Sidearm</label>
          <select
            value={profile.equippedSecondary}
            onChange={(e) => onEquipLoadout({ secondary: e.target.value })}
            className="w-full px-3 py-2 rounded bg-[#0b0d10] border border-slate-600 text-sm text-white"
          >
            {ownedPistols.map((id) => (
              <option key={id} value={id}>
                {WEAPON_MAP[id].name} (Lv.{profile.weaponLevels[id] || 1})
              </option>
            ))}
          </select>
        </div>

        <div className="p-3.5 rounded-lg bg-[#14181f]/95 border border-slate-700/80 space-y-2">
          <label className="block text-xs text-slate-400">Operator</label>
          <select
            value={profile.equippedCharacter}
            onChange={(e) => onEquipLoadout({ characterId: e.target.value })}
            className="w-full px-3 py-2 rounded bg-[#0b0d10] border border-slate-600 text-sm text-white"
          >
            {profile.ownedCharacters.map((id) => (
              <option key={id} value={id}>
                {CHARACTER_MAP[id]?.name || id}
              </option>
            ))}
          </select>
        </div>

        <div className="p-3.5 rounded-lg bg-[#14181f]/95 border border-slate-700/80 space-y-2">
          <label className="block text-xs text-slate-400">Weapon Skin</label>
          <select
            value={profile.equippedWeaponSkin}
            onChange={(e) => onEquipLoadout({ weaponSkinId: e.target.value })}
            className="w-full px-3 py-2 rounded bg-[#0b0d10] border border-slate-600 text-sm text-white"
          >
            {ownedWSkins.map((id) => (
              <option key={id} value={id}>
                {WEAPON_SKINS.find((s) => s.id === id)?.name}
              </option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-2 p-3.5 rounded-lg bg-[#14181f]/95 border border-slate-700/80 space-y-2">
          <label className="block text-xs text-slate-400">Character Skin</label>
          <select
            value={profile.equippedCharacterSkin}
            onChange={(e) => onEquipLoadout({ characterSkinId: e.target.value })}
            className="w-full px-3 py-2 rounded bg-[#0b0d10] border border-slate-600 text-sm text-white"
          >
            {ownedCSkins.map((id) => (
              <option key={id} value={id}>
                {CHARACTER_SKINS.find((s) => s.id === id)?.name}
              </option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-2 p-3.5 rounded-lg bg-[#14181f]/95 border border-slate-700/80 text-xs text-slate-300 flex items-center justify-between">
          <div>
            <div className="font-display font-bold text-white text-sm">
              {CHARACTER_MAP[profile.equippedCharacter]?.abilityName}
            </div>
            <p className="text-slate-400 mt-0.5">{CHARACTER_MAP[profile.equippedCharacter]?.abilityDescription}</p>
          </div>
          <span className="font-mono-num text-sky-300 shrink-0 ml-4">
            CD {CHARACTER_MAP[profile.equippedCharacter]?.abilityCooldown}s
          </span>
        </div>
      </div>
    </div>
  );
};

export const WeaponShopPanel: React.FC<ShopProps> = ({
  profile,
  busy,
  onBuyWeapon,
  onUpgradeWeapon,
  onEquipLoadout,
}) => {
  const [cat, setCat] = useState<WeaponCategory | 'all'>('all');
  const [selectedId, setSelectedId] = useState<string>(profile.equippedPrimary);

  const filtered = cat === 'all' ? WEAPONS : WEAPONS.filter((w) => w.category === cat);
  const w = WEAPON_MAP[selectedId] || filtered[0] || WEAPONS[0];
  const owned = profile.ownedWeapons.includes(w.id);
  const lv = profile.weaponLevels[w.id] || 1;
  const stats = getEffectiveWeaponStats(w.id, lv);
  const upgCost = getWeaponUpgradeCost(w, lv);
  const isEquipped = profile.equippedPrimary === w.id || profile.equippedSecondary === w.id;
  const rCol = RARITY_COLORS[w.rarity];

  return (
    <div className="h-full flex flex-col gap-2.5 overflow-hidden">
      <div className="flex gap-1.5 overflow-x-auto pb-1 shrink-0">
        {WEAPON_CATEGORIES.map((c) => (
          <button
            key={c.id}
            onClick={() => setCat(c.id)}
            className={`px-3 py-1.5 rounded text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer border ${
              cat === c.id
                ? 'bg-orange-500 border-orange-400 text-black font-bold'
                : 'bg-[#14181f] border-slate-700 text-slate-300 hover:border-slate-500'
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>

      <div className="flex-1 grid grid-cols-1 md:grid-cols-12 gap-3 min-h-0 overflow-hidden">
        <div className="md:col-span-6 overflow-y-auto tactical-scroll grid grid-cols-2 gap-2 content-start pr-1">
          {filtered.map((item) => {
            const own = profile.ownedWeapons.includes(item.id);
            const rc = RARITY_COLORS[item.rarity];
            const active = item.id === w.id;
            return (
              <button
                key={item.id}
                onClick={() => setSelectedId(item.id)}
                className={`text-left p-2.5 rounded-md border transition-colors cursor-pointer ${
                  active ? 'bg-[#1c232e]' : 'bg-[#14181f]/90 hover:bg-[#192029]'
                } ${rc.border}`}
              >
                <div className="flex items-center justify-between text-[10px]">
                  <span className={`font-semibold capitalize ${rc.text}`}>{item.rarity}</span>
                  <span className="font-mono-num text-slate-400">
                    {own ? `Lv.${profile.weaponLevels[item.id] || 1}` : `${item.price}`}
                  </span>
                </div>
                <div className="font-display font-bold text-sm text-white truncate mt-0.5">{item.name}</div>
                <div className="text-[10px] text-slate-400 capitalize">{item.category}</div>
              </button>
            );
          })}
        </div>

        <div className="md:col-span-6 flex flex-col gap-2.5 rounded-lg bg-[#14181f]/95 border border-slate-700/80 p-3 overflow-y-auto tactical-scroll">
          <div className="h-36 sm:h-40 rounded bg-[#0b0d10] border border-slate-800 relative overflow-hidden shrink-0">
            <PreviewCanvas mode="weapon" weaponId={w.id} weaponSkinId={profile.equippedWeaponSkin} />
            <div className={`absolute top-2 left-2.5 text-[11px] font-semibold capitalize ${rCol.text}`}>
              {w.rarity} · {w.category}
            </div>
            {owned && (
              <div className="absolute top-2 right-2.5 font-mono-num text-[11px] text-emerald-400 font-bold">
                Level {lv}/5
              </div>
            )}
          </div>

          <div>
            <h3 className="font-display text-lg font-bold text-white leading-tight">{w.name}</h3>
            <p className="text-xs text-slate-400 mt-0.5">{w.description}</p>
          </div>

          <div className="grid grid-cols-2 gap-x-4 gap-y-2">
            <StatBar label="Damage" value={stats.damage} max={100} display={`${stats.damage}${stats.pellets > 1 ? `×${stats.pellets}` : ''}`} />
            <StatBar label="Fire Rate" value={stats.fireRate} max={1100} display={`${stats.fireRate} RPM`} />
            <StatBar label="Range" value={stats.range} max={165} display={`${stats.range}m`} />
            <StatBar label="Accuracy" value={stats.accuracy * 100} max={100} display={`${Math.round(stats.accuracy * 100)}%`} />
            <StatBar label="Magazine" value={stats.magSize} max={100} display={`${stats.magSize}`} />
            <StatBar label="Reload" value={Math.max(0.5, 4 - stats.reloadTime)} max={3.5} display={`${stats.reloadTime}s`} />
          </div>

          {owned && (
            <div className="text-[11px] text-slate-300 bg-[#0b0d10] border border-slate-800 rounded p-2">
              {UPGRADE_PERKS.map((p) => (
                <div key={p.level} className={`flex justify-between ${p.level <= lv ? 'text-emerald-400' : 'text-slate-500'}`}>
                  <span>Lv.{p.level} {p.label}</span>
                  <span>{p.detail}</span>
                </div>
              ))}
            </div>
          )}

          <div className="flex gap-2 mt-auto pt-1">
            {!owned ? (
              <button
                disabled={busy || profile.coins < w.price}
                onClick={() => onBuyWeapon(w.id)}
                className="flex-1 py-2.5 rounded-md bg-orange-500 text-black font-display font-bold text-sm hover:bg-orange-400 disabled:opacity-40 cursor-pointer"
              >
                Purchase · {w.price} Coins
              </button>
            ) : (
              <>
                <button
                  disabled={isEquipped}
                  onClick={() =>
                    onEquipLoadout(w.category === 'pistol' ? { secondary: w.id } : { primary: w.id })
                  }
                  className="flex-1 py-2.5 rounded-md bg-sky-500/20 border border-sky-400/70 text-sky-100 font-display font-bold text-sm disabled:opacity-50 cursor-pointer"
                >
                  {isEquipped ? 'Equipped' : 'Equip'}
                </button>
                {lv < 5 && (
                  <button
                    disabled={busy || profile.coins < upgCost}
                    onClick={() => onUpgradeWeapon(w.id)}
                    className="flex-1 py-2.5 rounded-md bg-orange-500 text-black font-display font-bold text-sm hover:bg-orange-400 disabled:opacity-40 cursor-pointer"
                  >
                    Upgrade Lv.{lv + 1} · {upgCost}
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export const CharacterShopPanel: React.FC<ShopProps> = ({
  profile,
  busy,
  onBuyCharacter,
  onEquipLoadout,
}) => {
  const [selectedId, setSelectedId] = useState(profile.equippedCharacter);
  const [pose, setPose] = useState<'idle' | 'walk' | 'victory'>('idle');
  const ch = CHARACTER_MAP[selectedId] || CHARACTERS[0];
  const owned = profile.ownedCharacters.includes(ch.id);
  const equipped = profile.equippedCharacter === ch.id;
  const rc = RARITY_COLORS[ch.rarity];

  return (
    <div className="h-full grid grid-cols-1 md:grid-cols-12 gap-3 min-h-0 overflow-hidden">
      <div className="md:col-span-5 grid grid-cols-2 gap-2 overflow-y-auto tactical-scroll content-start pr-1">
        {CHARACTERS.map((item) => {
          const own = profile.ownedCharacters.includes(item.id);
          const col = RARITY_COLORS[item.rarity];
          return (
            <button
              key={item.id}
              onClick={() => setSelectedId(item.id)}
              className={`text-left p-3 rounded-md border cursor-pointer ${
                item.id === ch.id ? 'bg-[#1c232e]' : 'bg-[#14181f]/90 hover:bg-[#192029]'
              } ${col.border}`}
            >
              <div className="flex justify-between text-[10px]">
                <span className={`font-semibold capitalize ${col.text}`}>{item.rarity}</span>
                <span className="font-mono-num text-slate-400">{own ? 'Owned' : item.price}</span>
              </div>
              <div className="font-display font-bold text-sm text-white mt-0.5">{item.name}</div>
              <div className="text-[11px] text-slate-400">{item.role}</div>
            </button>
          );
        })}
      </div>

      <div className="md:col-span-7 grid grid-cols-1 sm:grid-cols-12 gap-3 rounded-lg bg-[#14181f]/95 border border-slate-700/80 p-3 overflow-y-auto tactical-scroll">
        <div className="sm:col-span-6 relative rounded bg-[#0b0d10] border border-slate-800 min-h-[220px]">
          <PreviewCanvas
            mode="character"
            characterId={ch.id}
            characterSkinId={profile.equippedCharacterSkin}
            weaponId={profile.equippedPrimary}
            weaponSkinId={profile.equippedWeaponSkin}
            pose={pose}
          />
          <div className="absolute bottom-2 left-2 right-2 flex justify-center gap-1.5">
            {(['idle', 'walk', 'victory'] as const).map((p) => (
              <button
                key={p}
                onClick={() => setPose(p)}
                className={`px-2.5 py-1 rounded text-[11px] capitalize border cursor-pointer ${
                  pose === p ? 'bg-sky-500/30 border-sky-400 text-white' : 'bg-[#0b0d10]/85 border-slate-600 text-slate-300'
                }`}
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        <div className="sm:col-span-6 flex flex-col justify-between gap-3">
          <div>
            <div className={`text-xs font-semibold capitalize ${rc.text}`}>
              {ch.rarity} · {ch.role}
            </div>
            <h3 className="font-display text-2xl font-bold text-white">{ch.name}</h3>
            <p className="text-xs text-slate-300 mt-1">{ch.description}</p>

            <div className="mt-4 p-3 rounded bg-[#0b0d10] border border-slate-700/80 space-y-1">
              <div className="text-xs font-semibold text-sky-400">Special Ability: {ch.abilityName}</div>
              <p className="text-xs text-slate-300">{ch.abilityDescription}</p>
              <div className="text-[11px] font-mono-num text-slate-400 pt-1">
                Duration {ch.abilityDuration}s · Cooldown {ch.abilityCooldown}s
              </div>
            </div>
          </div>

          {!owned ? (
            <button
              disabled={busy || profile.coins < ch.price}
              onClick={() => onBuyCharacter(ch.id)}
              className="w-full py-2.5 rounded-md bg-orange-500 text-black font-display font-bold text-sm hover:bg-orange-400 disabled:opacity-40 cursor-pointer"
            >
              Unlock Operator · {ch.price} Coins
            </button>
          ) : (
            <button
              disabled={equipped}
              onClick={() => onEquipLoadout({ characterId: ch.id })}
              className="w-full py-2.5 rounded-md bg-sky-500/20 border border-sky-400/70 text-sky-100 font-display font-bold text-sm disabled:opacity-50 cursor-pointer"
            >
              {equipped ? 'Equipped' : 'Equip Operator'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export const SkinsPanel: React.FC<ShopProps> = ({ profile, busy, onBuySkin, onEquipLoadout }) => {
  const [tab, setTab] = useState<'weapon' | 'character'>('weapon');
  const list = tab === 'weapon' ? WEAPON_SKINS : CHARACTER_SKINS;
  const [selectedId, setSelectedId] = useState<string>(list[0].id);
  const skin = list.find((s) => s.id === selectedId) || list[0];
  const owned = profile.ownedSkins.includes(skin.id);
  const equipped =
    tab === 'weapon' ? profile.equippedWeaponSkin === skin.id : profile.equippedCharacterSkin === skin.id;
  const rc = RARITY_COLORS[skin.rarity];

  return (
    <div className="h-full flex flex-col gap-2.5 overflow-hidden">
      <div className="flex gap-2 shrink-0">
        <button
          onClick={() => {
            setTab('weapon');
            setSelectedId(WEAPON_SKINS[0].id);
          }}
          className={`px-4 py-1.5 rounded text-xs font-semibold border cursor-pointer ${
            tab === 'weapon' ? 'bg-orange-500 border-orange-400 text-black' : 'bg-[#14181f] border-slate-700 text-slate-300'
          }`}
        >
          Weapon Skins ({WEAPON_SKINS.length})
        </button>
        <button
          onClick={() => {
            setTab('character');
            setSelectedId(CHARACTER_SKINS[0].id);
          }}
          className={`px-4 py-1.5 rounded text-xs font-semibold border cursor-pointer ${
            tab === 'character' ? 'bg-orange-500 border-orange-400 text-black' : 'bg-[#14181f] border-slate-700 text-slate-300'
          }`}
        >
          Character Skins ({CHARACTER_SKINS.length})
        </button>
        <span className="ml-auto text-[11px] text-slate-400 self-center">Cosmetic only · Zero combat advantage</span>
      </div>

      <div className="flex-1 grid grid-cols-1 md:grid-cols-12 gap-3 min-h-0 overflow-hidden">
        <div className="md:col-span-6 grid grid-cols-2 gap-2 overflow-y-auto tactical-scroll content-start pr-1">
          {list.map((s) => {
            const own = profile.ownedSkins.includes(s.id);
            const col = RARITY_COLORS[s.rarity];
            return (
              <button
                key={s.id}
                onClick={() => setSelectedId(s.id)}
                className={`text-left p-2.5 rounded-md border flex items-center gap-2.5 cursor-pointer ${
                  s.id === skin.id ? 'bg-[#1c232e]' : 'bg-[#14181f]/90 hover:bg-[#192029]'
                } ${col.border}`}
              >
                <div
                  className="w-8 h-8 rounded shrink-0 border border-white/20"
                  style={{ background: `linear-gradient(135deg, ${s.primaryColor}, ${s.accentColor})` }}
                />
                <div className="min-w-0 flex-1">
                  <div className="font-display font-bold text-xs text-white truncate">{s.name}</div>
                  <div className={`text-[10px] capitalize ${col.text}`}>
                    {s.rarity} · {own ? 'Owned' : `${s.price}`}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        <div className="md:col-span-6 flex flex-col gap-3 rounded-lg bg-[#14181f]/95 border border-slate-700/80 p-3">
          <div className="flex-1 min-h-[190px] rounded bg-[#0b0d10] border border-slate-800 overflow-hidden relative">
            <PreviewCanvas
              mode={tab}
              weaponId={profile.equippedPrimary}
              weaponSkinId={tab === 'weapon' ? skin.id : profile.equippedWeaponSkin}
              characterId={profile.equippedCharacter}
              characterSkinId={tab === 'character' ? skin.id : profile.equippedCharacterSkin}
            />
            <div className={`absolute top-2 left-2.5 text-xs font-semibold capitalize ${rc.text}`}>{skin.rarity}</div>
          </div>
          <div>
            <h3 className="font-display text-lg font-bold text-white">{skin.name}</h3>
            <p className="text-xs text-slate-400">{skin.description}</p>
          </div>
          {!owned ? (
            <button
              disabled={busy || profile.coins < skin.price}
              onClick={() => onBuySkin(skin.id)}
              className="w-full py-2.5 rounded-md bg-orange-500 text-black font-display font-bold text-sm hover:bg-orange-400 disabled:opacity-40 cursor-pointer"
            >
              Unlock Skin · {skin.price} Coins
            </button>
          ) : (
            <button
              onClick={() =>
                onEquipLoadout(
                  tab === 'weapon'
                    ? { weaponSkinId: equipped ? 'ws_default' : skin.id }
                    : { characterSkinId: equipped ? 'cs_military_classic' : skin.id }
                )
              }
              className="w-full py-2.5 rounded-md bg-sky-500/20 border border-sky-400/70 text-sky-100 font-display font-bold text-sm cursor-pointer"
            >
              {equipped ? 'Unequip (Reset Default)' : 'Equip Skin'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
