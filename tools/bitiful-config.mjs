import { closeSync, constants, fstatSync, openSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

// Only server-side asset tools import this module. Keep credentials out of process.env.
export function bitifulCredentials(env = process.env, home = homedir()) {
    let values = env;
    if (env.BITIFUL_ACCESS_KEY_ID === undefined && env.BITIFUL_SECRET_ACCESS_KEY === undefined) {
        const file = path.join(home, '.config/game-bitiful/credentials.json');
        let fd;
        try {
            fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
            const info = fstatSync(fd);
            if (!info.isFile() || info.uid !== process.getuid() || (info.mode & 0o777) !== 0o600) {
                throw new Error();
            }
            values = JSON.parse(readFileSync(fd, 'utf8'));
        } catch {
            // A JSON parse error can include a fragment of the source file.
            throw new Error(`无法读取缤纷云配置，请检查 ${file} 的 JSON、所有者和权限 600`);
        } finally {
            if (fd !== undefined) closeSync(fd);
        }
    }
    const accessKeyId = values?.BITIFUL_ACCESS_KEY_ID;
    const secretAccessKey = values?.BITIFUL_SECRET_ACCESS_KEY;
    if (typeof accessKeyId !== 'string' || !accessKeyId.trim() || typeof secretAccessKey !== 'string' || !secretAccessKey.trim()) {
        throw new Error('请成对配置 BITIFUL_ACCESS_KEY_ID 和 BITIFUL_SECRET_ACCESS_KEY');
    }
    return { accessKeyId: accessKeyId.trim(), secretAccessKey: secretAccessKey.trim() };
}
