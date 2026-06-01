import { _decorator, Component, Animation, AnimationClip, SpriteFrame, resources } from 'cc';
const { ccclass, property } = _decorator;


//这是Cocos Creator 内置的AnimationClip.createWithSpriteFrames()方法

@ccclass('FrameAnimationCreator')
export class FrameAnimationCreator extends Component {
    @property([SpriteFrame])
    spriteFrames: SpriteFrame[] = []; // 在编辑器中，按顺序拖入所有序列帧图片

    start() {
        // 检查资源是否齐全
        if (!this.spriteFrames || this.spriteFrames.length === 0) {
            console.warn("没有序列帧图片被指定！");
            return;
        }

        // 1. 创建动画剪辑，参数是 SpriteFrame 数组和帧率（这里设置为每秒16帧）
        const clip = AnimationClip.createWithSpriteFrames(this.spriteFrames, 16);
        clip.name = 'my_sequence_animation'; // 为动画剪辑命名
        
        // 设置播放模式为 PingPong（来回循环）
        clip.wrapMode = AnimationClip.WrapMode.PingPong;
        
        // 2. 设置动画的播放模式为循环（可选）
        clip.wrapMode = AnimationClip.WrapMode.Loop;
        
        // 3. 获取节点上的 Animation 组件并添加剪辑
        const animation = this.getComponent(Animation);
        if (animation) {
            animation.addClip(clip);
            // 4. 播放动画
            animation.play(clip.name);
        }
    }
}

// 代码简要解释：

// 准备素材：脚本中 @property([SpriteFrame]) spriteFrames 这一行，让你能在 Cocos Creator 编辑器的属性面板中，按正确的动画顺序将图片拖拽进去。

// 创建动画：调用 AnimationClip.createWithSpriteFrames(spriteFrames, 12)，即可根据你提供的图片数组和每秒12帧的帧率，快速生成一个动画剪辑。

// 播放动画：最后，animation.addClip(clip) 将这个新剪辑添加到动画组件中，animation.play(clip.name) 就可以立即播放了。