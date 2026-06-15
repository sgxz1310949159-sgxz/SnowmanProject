import { _decorator, Component, Node, AudioClip, AudioSource, Enum } from 'cc';
const { ccclass, property } = _decorator;

// 💡 严格对应你准备好的 18 个音效枚举
export enum SoundType {
    JUMP_THREE,       // 1. 跳跃（三段完全体）
    JUMP_TWO,         // 2. 跳跃（头身两段）
    JUMP_HEAD,        // 3. 跳跃（单独头）
    DETACH_BASE,      // 4. 拆解（拆除基座）
    DETACH_BODY,      // 5. 拆解（拆除身体）
    ASSEMBLE_BASE,    // 6. 合并（合并基座）
    ASSEMBLE_BODY,    // 7. 合并（合并身体）
    CANNON_FIRE,      // 8. 大炮发射
    MOVE_WATER,       // 9. 水状态下的移动
    MOVE_SOLID,       // 10. 固体状态下的移动（雪地行走）
    WATER_ASSEMBLE,   // 11. 水状态下的合成
    GAS_LOOP,         // 12. 气态下保持的声音（循环）
    CHANGE_SOLID,     // 13. 变化为固体
    CHANGE_WATER,     // 14. 变化为液态
    CHANGE_GAS,       // 15. 变化为气态
    BUTTON_CLICK,     // 16. 按钮按下
    CREVICE_USE,      // 17. 石头缝机关使用
    PRESSURE_PLATE    // 18. 压板压下
}
Enum(SoundType);

// 辅助结构体：用于在编辑器面板展现“音效类型 -> 音频资源”的绑定
@ccclass('SoundMapping')
class SoundMapping {
    @property({ type: SoundType }) public type: SoundType = SoundType.JUMP_THREE;
    @property({ type: AudioClip }) public clip: AudioClip | null = null;
}

@ccclass('AudioManager')
export class AudioManager extends Component {

    public static instance: AudioManager | null = null;

    @property({ type: [SoundMapping], tooltip: "在这里统一绑定所有的音效资源" })
    public soundClips: SoundMapping[] = [];

    private audioSource: AudioSource | null = null;
    // 用于追踪正在循环播放的音频源（如走路声、气态嗡嗡声）
    private loopSources: Map<SoundType, AudioSource> = new Map();

    onLoad() {
        // 单例初始化
        if (AudioManager.instance === null) {
            AudioManager.instance = this;
        } else {
            this.node.destroy();
            return;
        }

        this.audioSource = this.getComponent(AudioSource) || this.addComponent(AudioSource);
    }

    /**
     * 💡 播放普通即时音效（如跳跃、爆炸、按钮点击，可重叠播放）
     */
    public playSFX(type: SoundType, volume: number = 1.0) {
        if (!this.audioSource) return;
        let clip = this.getClipByType(type);
        if (clip) {
            this.audioSource.playOneShot(clip, volume);
        }
    }

    /**
     * 💡 播放循环音效（如脚步声、气态保持声）
     */
    public playLoop(type: SoundType, volume: number = 1.0) {
        if (this.loopSources.has(type)) return; // 已经在播了，不重复创建

        let clip = this.getClipByType(type);
        if (clip) {
            let newTargetNode = new Node(`LoopSound_${SoundType[type]}`);
            this.node.addChild(newTargetNode);
            let source = newTargetNode.addComponent(AudioSource);
            source.clip = clip;
            source.loop = true;
            source.volume = volume;
            source.play();
            this.loopSources.set(type, source);
        }
    }

    /**
     * 💡 停止指定的循环音效
     */
    public stopLoop(type: SoundType) {
        let source = this.loopSources.get(type);
        if (source) {
            source.stop();
            source.node.destroy(); // 销毁临时节点
            this.loopSources.delete(type);
        }
    }

    private getClipByType(type: SoundType): AudioClip | null {
        let mapping = this.soundClips.find(item => item.type === type);
        return mapping ? mapping.clip : null;
    }
}