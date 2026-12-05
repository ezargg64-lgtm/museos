export declare function randomToken(prefix: string): string;
export declare function sha256Hex(value: string): string;
export declare function isValidRedirectUri(uri: string): boolean;
export declare function parseBearer(header: string | null | undefined): string | null;
export declare function mapRpcError(message: string): {
  status: number;
  message: string;
};
export declare function encryptApiKey(plaintext: string, secret: string): string;
export declare function decryptApiKey(payload: string, secret: string): string;
export declare function isPrivateIp(rawHost: string): boolean;
export declare function isPrivateHost(host: string): boolean;
export declare function validateBaseUrl(
  raw: string,
  nodeEnv?: string,
): { url?: string; error?: string };
