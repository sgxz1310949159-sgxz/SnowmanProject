import { _decorator, Component, Node, Collider2D, Contact2DType, IPhysics2DContact, Vec3, input, Input, EventKeyboard, KeyCode, tween, Camera, find } from 'cc';
import { PlayerController, PlayerState } from './PlayerController';
import { AudioManager, SoundType } from './AudioManager';
const { ccclass, property } = _decorator;

@ccclass('CreviceTrigger')
export class CreviceTrigger extends Component {

    @property(Node)
    public interactButton: Node | null = null; // 靠近时显示的进入按钮

    @property(Node)
    public exitPoint: Node | null = null;      // 石头缝底部的出口位置点

    @property(Camera)
    public mainCamera: Camera | null = null;   // 绑定的主摄像机

    @property({ tooltip: "镜头下移及水流渗透的耗时" })
    public travelTime: number = 1.5;

    private playerInZone: boolean = false;
    private currentPlayerNode: Node | null = null;
    private isPlayingAnimation: boolean = false; // 防重复触发锁

    start() {
        if (this.interactButton) {
            this.interactButton.active = false;
            this.interactButton.on(Node.EventType.TOUCH_END, this.onInteractClick, this);
        }

        let collider = this.getComponent(Collider2D);
        if (collider) {
            collider.on(Contact2DType.BEGIN_CONTACT, this.onBeginContact, this);
            collider.on(Contact2DType.END_CONTACT, this.onEndContact, this);
        }

        input.on(Input.EventType.KEY_DOWN, this.onKeyDown, this);

        // 如果没有手动绑定，尝试自动获取场景中的主摄像机
        if (!this.mainCamera) {
            let camNode = find("Canvas/Camera") || find("Main Camera");
            if (camNode) this.mainCamera = camNode.getComponent(Camera);
        }
    }

    onDestroy() {
        input.off(Input.EventType.KEY_DOWN, this.onKeyDown, this);
    }

    onKeyDown(event: EventKeyboard) {
        if (event.keyCode === KeyCode.KEY_L) {
            if (this.interactButton && this.interactButton.active && !this.isPlayingAnimation) {
                this.onInteractClick();
            }
        }
    }

    onBeginContact(selfCollider: Collider2D, otherCollider: Collider2D, contact: IPhysics2DContact | null) {
        if (this.isPlayingAnimation || !otherCollider || !otherCollider.node) return;
        let targetNode = otherCollider.node;

        let mainPlayer = targetNode.name === 'Player' ? targetNode : (targetNode.parent?.getChildByName('Player') || find("Canvas/Player") || find("Player"));
        if (!mainPlayer) return;
        let mainCtrl = mainPlayer.getComponent(PlayerController);
        if (!mainCtrl) return;

        // 1. 如果是主角，且为水态，显示按钮
        if (targetNode.name === 'Player') {
            if (mainCtrl.currentState === PlayerState.WATER) {
                this.playerInZone = true;
                this.currentPlayerNode = targetNode;
                if (this.interactButton) this.interactButton.active = true;
            }
        } 
        // 2. 如果是独立零件，检查其是否为水态，是则直接自动渗透
        else if (targetNode.name.includes('Body') || targetNode.name.includes('Base')) {
            let partState = targetNode.name.includes('Body') ? mainCtrl.bodyPartState : mainCtrl.basePartState;
            if (partState === PlayerState.WATER) {
                this.processPartTraversal(targetNode);
            }
        }
    }

    onEndContact(selfCollider: Collider2D, otherCollider: Collider2D, contact: IPhysics2DContact | null) {
        if (!otherCollider || !otherCollider.node) return;
        if (otherCollider.node === this.currentPlayerNode) {
            this.playerInZone = false;
            this.currentPlayerNode = null;
            if (this.interactButton) this.interactButton.active = false;
        }
    }

    onInteractClick() {
        if (this.playerInZone && this.currentPlayerNode && !this.isPlayingAnimation) {
            if(AudioManager.instance) AudioManager.instance.playSFX(SoundType.BUTTON_CLICK);
            this.processPlayerTraversal(this.currentPlayerNode);
        }
    }

    /**
     * 💡 独立零件自动渗透逻辑（无镜头跟随）
     */
    private processPartTraversal(partNode: Node) {
        console.log(`💧 [${partNode.name}] 自动渗透进石头缝...`);
        partNode.active = false; // 瞬间隐藏
        
        // 经过相同的时间后，在出口出现
        this.scheduleOnce(() => {
            if (!partNode.isValid || !this.exitPoint) return;
            partNode.worldPosition = this.exitPoint.worldPosition;
            partNode.active = true;
        }, this.travelTime);
    }

    /**
     * 💡 主角渗透逻辑（附带电影级运镜）
     */
    private processPlayerTraversal(playerNode: Node) {
        if (!this.mainCamera || !this.exitPoint) {
            console.error("缺少 Camera 或 ExitPoint 绑定！");
            return;
        }

        this.isPlayingAnimation = true;
        if (this.interactButton) this.interactButton.active = false;
        this.playerInZone = false;

        // 冻结主角控制权并隐藏
        let playerCtrl = playerNode.getComponent(PlayerController);
        if (playerCtrl) playerCtrl.setControlEnable(false);
        playerNode.active = false;

        // --- 🎥 运镜开始 ---
        let camNode = this.mainCamera.node;

        // 播放声音
        if(AudioManager.instance) AudioManager.instance.playSFX(SoundType.CREVICE_USE);
        
        // 记录摄像机初始的 本地坐标 和 世界坐标
        let origCamPos = camNode.position.clone();
        let origCamWorld = camNode.worldPosition.clone(); 
        let origOrthoHeight = this.mainCamera.orthoHeight;
        
        // 目标缩放大小 (数值越小越放大)
        let zoomHeight = origOrthoHeight * 0.5; 

        // 🚨 核心修复：通过世界坐标的差值，计算出摄像机需要到达的精确本地坐标！
        let startWorld = this.node.worldPosition;
        let exitWorld = this.exitPoint.worldPosition;
        
        // 目标1：入口
        let targetStartPos = new Vec3(
            origCamPos.x + (startWorld.x - origCamWorld.x), 
            origCamPos.y + (startWorld.y - origCamWorld.y), 
            origCamPos.z
        );
        
        // 目标2：出口
        let targetExitPos = new Vec3(
            origCamPos.x + (exitWorld.x - origCamWorld.x), 
            origCamPos.y + (exitWorld.y - origCamWorld.y), 
            origCamPos.z
        );

        // 1. 放大并对焦到入口 (耗时 0.5 秒)
        tween(this.mainCamera).to(0.5, { orthoHeight: zoomHeight }, { easing: 'quadOut' }).start();
        tween(camNode).to(0.5, { position: targetStartPos }, { easing: 'quadOut' })
        .call(() => {
            
            // 2. 镜头顺着缝隙平移到出口 (耗时 this.travelTime)
            tween(camNode).to(this.travelTime, { position: targetExitPos }, { easing: 'linear' })
            .call(() => {
                
                // 3. 到达出口，吐出主角 (吐出必须用世界坐标)
                playerNode.worldPosition = this.exitPoint!.worldPosition;
                playerNode.active = true;

                // 4. 镜头恢复原状 (耗时 0.5 秒)
                tween(this.mainCamera).to(0.5, { orthoHeight: origOrthoHeight }, { easing: 'quadInOut' }).start();
                tween(camNode).to(0.5, { position: origCamPos }, { easing: 'quadInOut' })
                .call(() => {
                    // 运镜彻底结束，恢复控制权
                    this.isPlayingAnimation = false;
                    if (playerCtrl && playerCtrl.isValid) playerCtrl.setControlEnable(true);
                }).start();

            }).start();
        }).start();
    }
}