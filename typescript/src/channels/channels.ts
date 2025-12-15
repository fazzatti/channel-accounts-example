import { Ed25519PublicKey } from "@colibri/core";

enum ChannelStatus {
  FREE,
  BUSY,
}

export class Channels {
  private channelMap: Map<Ed25519PublicKey, ChannelStatus> = new Map();
  constructor(channels: Ed25519PublicKey[]) {
    channels.forEach((channel) => {
      this.addChannel(channel);
    });
  }

  public addChannel(channel: Ed25519PublicKey) {
    this.channelMap.set(channel, ChannelStatus.FREE);
  }

  public awaitFreeChannel(): Promise<Ed25519PublicKey> {
    return new Promise((resolve) => {
      const checkInterval = setInterval(() => {
        const freeChannel = this.getFreeChannel();
        if (freeChannel) {
          clearInterval(checkInterval);
          resolve(freeChannel);
        }
      }, 100); // Check every 100ms
    });
  }

  public getFreeChannel(): Ed25519PublicKey | null {
    for (const [channel, status] of this.channelMap.entries()) {
      if (status === ChannelStatus.FREE) {
        this.channelMap.set(channel, ChannelStatus.BUSY);
        return channel;
      }
    }
    return null;
  }

  public releaseChannel(channel: Ed25519PublicKey) {
    if (this.channelMap.has(channel)) {
      this.channelMap.set(channel, ChannelStatus.FREE);
    } else {
      throw new Error("Channel not found");
    }
  }
}
