// RFC 9562 §5.5 name-based UUIDs (version 5, SHA-1), synchronous: an id derived from a name is the
// same on every call, in every tab and after a reload (#1274 S4: the "Add as new" create id).
// Web Crypto's `subtle.digest` is async, and the repo has no uuid dependency: SHA-1 is computed here.

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const rotl = (value: number, bits: number): number => (value << bits) | (value >>> (32 - bits));

/** SHA-1 (FIPS 180-4) of `bytes`: 20 bytes. Only for ids, never for security. */
const sha1 = (bytes: Uint8Array): Uint8Array => {
    const paddedLength = Math.ceil((bytes.length + 9) / 64) * 64;
    const padded = new Uint8Array(paddedLength);
    const view = new DataView(padded.buffer);
    const bitLength = bytes.length * 8;

    padded.set(bytes);
    padded[bytes.length] = 0x80;
    view.setUint32(paddedLength - 8, Math.floor(bitLength / 2 ** 32));
    view.setUint32(paddedLength - 4, bitLength >>> 0);

    const hash = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0];
    const words = new Uint32Array(80);

    for (let offset = 0; offset < paddedLength; offset += 64) {
        for (let i = 0; i < 16; i += 1) {
            words[i] = view.getUint32(offset + i * 4);
        }
        for (let i = 16; i < 80; i += 1) {
            words[i] = rotl(
                (words[i - 3] ?? 0) ^
                    (words[i - 8] ?? 0) ^
                    (words[i - 14] ?? 0) ^
                    (words[i - 16] ?? 0),
                1,
            );
        }
        let [a, b, c, d, e] = hash as [number, number, number, number, number];

        for (let i = 0; i < 80; i += 1) {
            let mixed: number;
            let constant: number;

            if (i < 20) {
                mixed = (b & c) | (~b & d);
                constant = 0x5a827999;
            } else if (i < 40) {
                mixed = b ^ c ^ d;
                constant = 0x6ed9eba1;
            } else if (i < 60) {
                mixed = (b & c) | (b & d) | (c & d);
                constant = 0x8f1bbcdc;
            } else {
                mixed = b ^ c ^ d;
                constant = 0xca62c1d6;
            }
            const next = (rotl(a, 5) + mixed + e + constant + (words[i] ?? 0)) >>> 0;

            e = d;
            d = c;
            c = rotl(b, 30) >>> 0;
            b = a;
            a = next;
        }
        hash[0] = ((hash[0] ?? 0) + a) >>> 0;
        hash[1] = ((hash[1] ?? 0) + b) >>> 0;
        hash[2] = ((hash[2] ?? 0) + c) >>> 0;
        hash[3] = ((hash[3] ?? 0) + d) >>> 0;
        hash[4] = ((hash[4] ?? 0) + e) >>> 0;
    }
    const digest = new Uint8Array(20);
    const digestView = new DataView(digest.buffer);

    hash.forEach((word, index) => {
        digestView.setUint32(index * 4, word);
    });
    return digest;
};

const uuidBytes = (uuid: string): Uint8Array => {
    if (!UUID_PATTERN.test(uuid)) {
        throw new Error('Not a UUID');
    }
    const hex = uuid.replace(/-/g, '');

    return Uint8Array.from({ length: 16 }, (_, index) =>
        Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16),
    );
};

const toUuidString = (bytes: Uint8Array): string => {
    const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');

    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
};

/**
 * The version 5 UUID of `name` (UTF-8) in `namespace` (a UUID): lower case, the same for the same
 * inputs. Throws when `namespace` is not a UUID.
 */
export const uuidV5 = (name: string, namespace: string): string => {
    const nameBytes = new TextEncoder().encode(name);
    const input = new Uint8Array(16 + nameBytes.length);

    input.set(uuidBytes(namespace));
    input.set(nameBytes, 16);

    const bytes = sha1(input).slice(0, 16);

    bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x50;
    bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
    return toUuidString(bytes);
};
