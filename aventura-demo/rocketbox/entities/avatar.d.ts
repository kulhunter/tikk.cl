import type { Group } from 'three';

export interface AvatarOptions {
  crowd?: boolean;
  castShadow?: boolean;
  tint?: unknown;
}

export declare class Avatar {
  static preload(type: string): Promise<void>;
  static create(type: string, options?: AvatarOptions): Promise<Avatar>;
  readonly root: Group;
  setIdle(motion: string): Promise<void>;
  emote(motion: string, seconds: number): Promise<void>;
  setFar(far: boolean): void;
  tickGesture(dt: number): void;
  updateLoco(speed: number, dt: number): void;
  dispose(): void;
}

export declare function atlasCrowdBodies(types: string[]): Promise<void>;
