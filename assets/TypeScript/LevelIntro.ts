import { _decorator, Component, Node, Camera, tween, Vec3, find } from 'cc';
import { PlayerController } from './PlayerController';
const { ccclass, property } = _decorator;

@ccclass('LevelIntro')
export class LevelIntro extends Component {

    @property({ type: Camera, tooltip: "主摄像机" })
    public mainCamera: Camera | null = null;

    @property({ type: Node, tooltip: "本关终点目标 (如：胡萝卜)" })
    public targetGoal: Node | null = null; 

    // ======== 💡 新增：触发与恢复控制 ========
    @property({ tooltip: "是否在进入场景后自动播放？(第0关请取消勾选)" })
    public autoPlayOnStart: boolean = true;

    @property({ tooltip: "特写时的摄像机视野大小 (越小越放大)" })
    public zoomOrthoHeight: number = 180;

    @property({ tooltip: "运镜结束后恢复的正常视野大小 (如果填 0，则自动使用当前大小)" })
    public restoreOrthoHeight: number = 0; 

    // ======== 💡 新增：运镜安全边界 (防止看到地图外) ========
    @property({ tooltip: "镜头允许移动到的最大 X 坐标 (右边界)" })
    public maxX: number = 2000;
    @property({ tooltip: "镜头允许移动到的最小 X 坐标 (左边界)" })
    public minX: number = -2000;
    @property({ tooltip: "镜头允许移动到的最大 Y 坐标 (上边界)" })
    public maxY: number = 2000;
    @property({ tooltip: "镜头允许移动到的最小 Y 坐标 (下边界)" })
    public minY: number = -2000;

    @property({ tooltip: "单程移动耗时 (秒)" })
    public moveDuration: number = 1.2;

    @property({ tooltip: "停留在目标上的展示时间 (秒)" })
    public holdDuration: number = 1.0;

    start() {
        // 💡 修复问题 2：通过开关控制是否自动播放
        if (this.autoPlayOnStart) {
            this.scheduleOnce(() => {
                this.playIntroAnimation();
            }, 0.1);
        }
    }

    /**
     * 💡 修复问题 2：将播放函数改为 public，以便 UI 按钮可以调用它！
     */
    public playIntroAnimation() {
        if (!this.mainCamera || !this.targetGoal) {
            console.warn("LevelIntro 缺少 Camera 或 目标节点 绑定，跳过开场动画。");
            return;
        }

        let playerNode = find("Canvas/Player") || find("Player");
        let playerCtrl: PlayerController | null = null;
        if (playerNode) {
            playerCtrl = playerNode.getComponent(PlayerController);
            if (playerCtrl) playerCtrl.setControlEnable(false); 
        }

        let camNode = this.mainCamera.node;
        let origCamPos = camNode.position.clone();
        let origCamWorld = camNode.worldPosition.clone();
        
        // 💡 修复问题 3：解决第 0 关相机状态错乱的问题
        // 如果开发者在面板上指定了恢复大小，就用指定的；否则用运镜前那一瞬间的大小
        let finalOrthoHeight = this.restoreOrthoHeight > 0 ? this.restoreOrthoHeight : this.mainCamera.orthoHeight;

        let goalWorld = this.targetGoal.worldPosition;
        
        // 计算目标位置
        let targetX = origCamPos.x + (goalWorld.x - origCamWorld.x);
        let targetY = origCamPos.y + (goalWorld.y - origCamWorld.y);

        // 💡 修复问题 1：给运镜加上“安全锁”，死死卡住边界，绝不穿帮！
        targetX = Math.max(this.minX, Math.min(this.maxX, targetX));
        targetY = Math.max(this.minY, Math.min(this.maxY, targetY));

        let targetPos = new Vec3(targetX, targetY, origCamPos.z);

        // --- 🎬 执行 Tween 电影级运镜 ---
        tween(this.mainCamera).to(this.moveDuration, { orthoHeight: this.zoomOrthoHeight }, { easing: 'quadInOut' }).start();
        tween(camNode).to(this.moveDuration, { position: targetPos }, { easing: 'quadInOut' })
        .delay(this.holdDuration) 
        .call(() => {
            
            // 回程：恢复到指定的 finalOrthoHeight
            tween(this.mainCamera).to(this.moveDuration, { orthoHeight: finalOrthoHeight }, { easing: 'quadInOut' }).start();
            tween(camNode).to(this.moveDuration, { position: origCamPos }, { easing: 'quadInOut' })
            .call(() => {
                if (playerCtrl && playerCtrl.isValid) {
                    playerCtrl.setControlEnable(true); 
                }
            }).start();
        }).start();
    }
}