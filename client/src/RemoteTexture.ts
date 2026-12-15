const base = "https://wechat-game.s3.bitiful.net/dev/probe/";
export const urls = {
    Wood: "resources/wood.jpg",
    A: base + "441b545b74aab8426acc49bd3995bd72ff26417d5167828d72e1895fd907cf1b.png",
    B: base + "421cdd6997312dcbac066d51806315fcc50dea9ac5b76cb800faf4b1927cb353.png",
    "404": base + "missing.png"
};

type Version = Exclude<keyof typeof urls, "404">;
type Status = Version | "LOCAL" | "LOADING";

export class RemoteTexture<Texture> {
    private version: Version = "A";
    private request = 0;
    private load: (url: string) => Promise<Texture | null>;
    private display: (texture: Texture | null, status: Status) => void;

    constructor(load: (url: string) => Promise<Texture | null>, display: (texture: Texture | null, status: Status) => void) {
        this.load = load;
        this.display = display;
    }

    async select(choice: keyof typeof urls): Promise<void> {
        if (choice !== "404") this.version = choice;
        const request = ++this.request;
        this.display(null, "LOADING");
        const texture = await this.load(urls[choice]).catch(() => null);
        if (request !== this.request) return;
        if (texture && choice !== "404") this.display(texture, choice);
        else this.display(null, "LOCAL");
    }

    retry(): Promise<void> {
        return this.select(this.version);
    }
}
