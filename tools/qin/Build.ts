// Level zero is the untouched starting crossbow. Replace this object on pick so
// projectiles already airborne keep the exact build they were fired with.
export const cores = ['multi', 'pierce', 'boom', 'frost'] as const;
export type Core = typeof cores[number];
export type Support = 'speed' | 'crit' | 'scatter';
export type Skill = Core | Support;
export type Levels = Readonly<Record<Skill, number>>;
export const emptyBuild: Levels = { multi: 0, pierce: 0, boom: 0, frost: 0, speed: 0, crit: 0, scatter: 0 };
export const recipes: Record<Core, Support> = { multi:'speed', pierce:'crit', boom:'scatter', frost:'speed' };
export const ultimate = { multi:'暴雨连弩', pierce:'破阵金矢', boom:'烽火连爆', frost:'霜天碎玉' };
export const skills = {
    multi:   { name:'连弩', color:'#ffcb6b', effects:['每两轮加一箭','每轮加一箭','每三轮射三箭'] },
    pierce:  { name:'穿透', color:'#76efbd', effects:['续穿 1 人','续穿 2 人','续穿 3 人'] },
    boom:    { name:'爆裂', color:'#ff9366', effects:['近距溅射','扩大爆炸范围','大范围重爆'] },
    frost:   { name:'冰霜', color:'#8bdfff', effects:['减速 30%','两击冻结','冻结更久'] },
    speed:   { name:'疾射', color:'#ffce80', effects:['攻速 +25%','再提速 25%'] },
    crit:    { name:'会心', color:'#a1f5cb', effects:['暴击率 15%','暴击率 30%'] },
    scatter: { name:'散射', color:'#ffb28b', effects:['两侧各加一箭'] }
};
const evolutionEffect = { multi:'每三轮五箭', pierce:'续穿必暴击', boom:'触发二次爆炸', frost:'破冰冲击' };
const all = Object.keys(skills) as Skill[];
export const isCore = (id: Skill): id is Core => cores.includes(id as Core);
export const evolved = (levels: Levels, id: Core) => levels[id] === 3 && levels[recipes[id]] > 0;
export const cap = (id: Skill) => skills[id].effects.length;
export function upgrade(levels: Levels, id: Skill): Levels {
    if (levels[id] >= cap(id)) throw new Error(`满级技能 ${id}`);
    return { ...levels, [id]: levels[id] + 1 };
}
export function unlocks(before: Levels, after: Levels) {
    return cores.filter(id => !evolved(before, id) && evolved(after, id));
}

export class Draft {
    levels = emptyBuild;
    history: Skill[] = [];
    private missing?: Core;
    private random: number;
    constructor(seed: number) { this.random = seed >>> 0; }
    private take(pool: Skill[]): Skill {
        // Independent of enemy spawns and crit rolls.
        this.random = (Math.imul(this.random, 1664525) + 1013904223) >>> 0;
        return pool.splice(Math.floor(this.random / 4294967296 * pool.length), 1)[0];
    }
    offer(): Skill[] {
        if (!this.history.length) {
            const pool = [...cores];
            const first = [this.take(pool), this.take(pool), this.take(pool)];
            this.missing = pool[0];
            return first;
        }
        const result: Skill[] = [];
        const available = all.filter(id => this.levels[id] < cap(id));
        const reserve = (id: Skill) => {
            const n = available.indexOf(id);
            if (n !== -1) result.push(available.splice(n,1)[0]);
        };
        const focus = [...this.history].reverse().find((id): id is Core => isCore(id) && !evolved(this.levels,id));
        if (focus) {
            reserve(focus);
            if (!this.levels[recipes[focus]]) reserve(recipes[focus]);
        }
        if (this.history.length === 1 && this.missing) reserve(this.missing);
        while (result.length < 3 && available.length) result.push(this.take(available));
        return result;
    }
    pick(id: Skill): Core[] {
        const old = this.levels;
        this.levels = upgrade(old,id);
        this.history.push(id);
        return unlocks(old,this.levels);
    }
    describe(id: Skill) {
        const next = upgrade(this.levels,id);
        const ready = unlocks(this.levels,next);
        const matching = cores.filter(core => recipes[core] === id);
        const partner = isCore(id) ? skills[recipes[id]].name : matching.map(c => skills[c].name).join('、');
        const recipe = isCore(id) ? `Ⅲ + ${partner}${this.levels[recipes[id]] ? ' ✓' : ''}` : `配${partner}`;
        return {
            id, level:next[id], name:skills[id].name, ready,
            desc:skills[id].effects[this.levels[id]],
            recipe: ready.length ? ultimate[ready[0]] : recipe,
            detail: ready.length > 1 ? ultimate[ready[1]] : ready.length ? evolutionEffect[ready[0]] : isCore(id) ? ultimate[id] : '辅助弩术'
        };
    }
    summary() {
        return [...new Set(this.history)].map(id => isCore(id) && evolved(this.levels,id)
            ? ultimate[id] : skills[id].name + this.levels[id]).join(' · ');
    }
}

export function volley(levels: Levels, round: number) {
    const rain = evolved(levels,'multi') && round % 3 === 0;
    const count = rain ? 5 : levels.multi === 3 && round % 3 === 0 ? 3
        : levels.multi >= 2 || (levels.multi === 1 && round % 2 === 0) ? 2 : 1;
    const angles = [0];
    for (let i=1; i<count; i++) angles.push((i%2 ? -1 : 1) * Math.ceil(i/2) * .022);
    if (levels.scatter) angles.push(-.235, .235);
    return { angles, rain };
}

export const splashRadius = [0, 2, 2.5, 3];
export const splashDamage = [0, .65, .9, 1.2];
export const slowFraction = [0, .30, .45, .55];
export type Chill = { slow: number; frozen: number; stacks: number; resistance: number; amount: number };
export const clearChill = (): Chill => ({ slow:0, frozen:0, stacks:0, resistance:0, amount:0 });
export function applyFrost(state: Chill, levels: Levels, armored: boolean): 'slow' | 'freeze' | 'shatter' | undefined {
    if (!levels.frost) return;
    state.amount = slowFraction[levels.frost] * (armored ? .45 : 1);
    state.slow = 1.55;
    if (state.frozen > 0 && evolved(levels,'frost')) {
        state.frozen = 0;
        state.stacks = 0;
        return 'shatter';
    }
    if (levels.frost >= 2 && !state.resistance && ++state.stacks >= 2) {
        state.frozen = (levels.frost === 3 ? 1.15 : .78) * (armored ? .55 : 1);
        state.resistance = state.frozen + .7;
        state.stacks = 0;
        return 'freeze';
    }
    return 'slow';
}
export function thaw(state: Chill, dt: number) {
    state.frozen = Math.max(0, state.frozen-dt);
    state.resistance = Math.max(0, state.resistance-dt);
    state.slow = Math.max(0, state.slow-dt);
    if (!state.slow) state.stacks = 0;
    return state.frozen ? 0 : state.slow ? 1-state.amount : 1;
}
