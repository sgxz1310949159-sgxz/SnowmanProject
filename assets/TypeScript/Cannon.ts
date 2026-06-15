import { _decorator, Component, Node, Collider2D, Contact2DType, IPhysics2DContact, RigidBody2D, Vec2, Vec3, find, input, Input, EventKeyboard, KeyCode } from 'cc';
import { PlayerController, PlayerState } from './PlayerController';
import { AudioManager, SoundType } from './AudioManager';
const { ccclass, property } = _decorator;

@ccclass('Cannon')
export class Cannon extends Component {

    // 删掉原本的 launchForce，替换为以下精细化力度
    @property({ tooltip: "1. 单独头的发射速度" })
    public speedHeadOnly: number = 30;

    @property({ tooltip: "2. 头+身体组合的发射速度 (包含完整三段体)" })
    public speedHeadAndBody: number = 25;

    @property({ tooltip: "3. 单独身体的发射速度" })
    public speedBodyOnly: number = 25;

    @property({ tooltip: "4. 单独基座的发射速度" })
    public speedBaseOnly: number = 20;

    @property({ tooltip: "发射角度 (0度向右，90度向上)" })
    public launchAngle: number = 45;

    @property(Node) 
    public interactButton: Node | null = null; // 靠近门时显示的按钮
    
    @property(Node) 
    public barrelExit: Node | null = null;     // 炮口发射位置点

    private playerInZone: boolean = false;
    private currentPlayer: PlayerController | null = null;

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

        // 💡 新增：注册全局键盘监听
        input.on(Input.EventType.KEY_DOWN, this.onKeyDown, this);
    }

    // 💡 隐患修复 1：在节点销毁时必须注销监听，防止切换关卡时内存泄漏！
    onDestroy() {
        input.off(Input.EventType.KEY_DOWN, this.onKeyDown, this);
    }

    // 💡 键盘按下回调
    onKeyDown(event: EventKeyboard) {
        if (event.keyCode === KeyCode.KEY_L) {
            // 如果玩家在感应区内，且按钮当前是显示状态，则等同于点击了按钮
            if (this.interactButton && this.interactButton.active) {
                this.onInteractClick();
            }
        }
    }

    onBeginContact(selfCollider: Collider2D, otherCollider: Collider2D, contact: IPhysics2DContact | null) {
        if (!otherCollider || !otherCollider.node) return;
        let targetNode = otherCollider.node;

        // 1. 判断是否是主角
        let playerCtrl = targetNode.getComponent(PlayerController);
        if (playerCtrl) {
            // 💡 状态防线：水态和气态直接无视大炮入口
            if (playerCtrl.currentState !== PlayerState.SOLID) return;
            
            this.playerInZone = true;
            this.currentPlayer = playerCtrl;
            if (this.interactButton) this.interactButton.active = true;
            return;
        }

        // 2. 判断是否是拆卸的零件 (一旦接触，直接自动吸入！)
        if (targetNode.name.includes('Body') || targetNode.name.includes('Base')) {
            this.loadAndFire(targetNode, false);
        }
    }

    onEndContact(selfCollider: Collider2D, otherCollider: Collider2D, contact: IPhysics2DContact | null) {
        if (!otherCollider || !otherCollider.node) return;
        let playerCtrl = otherCollider.node.getComponent(PlayerController);
        
        // 只有当离开的是主角，才隐藏按钮
        if (playerCtrl && playerCtrl === this.currentPlayer) {
            this.playerInZone = false;
            this.currentPlayer = null;
            if (this.interactButton) this.interactButton.active = false;
        }
    }

    onInteractClick() {
        if(AudioManager.instance) AudioManager.instance.playSFX(SoundType.BUTTON_CLICK);
        if (this.playerInZone && this.currentPlayer) {
            this.loadAndFire(this.currentPlayer.node, true);
            
            // 进炮后清理状态
            this.playerInZone = false;
            this.currentPlayer = null;
            if (this.interactButton) this.interactButton.active = false;
        }
    }

    /**
     * 💡 装填并发射核心逻辑
     */
    private loadAndFire(targetNode: Node, isPlayer: boolean) {
        targetNode.active = false; 
        console.log(`📥 [${targetNode.name}] 已装入大炮，等待 0.5s...`);
        
        // 💡 关键修复 1：在给大炮发射速度【之前】，提前剥夺主角控制权！
        // 因为 setControlEnable(false) 内部会强制清零 X 轴，必须让它先清零，大炮再给速度
        let playerCtrl: PlayerController | null = null;
        if (isPlayer) {
            playerCtrl = targetNode.getComponent(PlayerController);
            if (playerCtrl) playerCtrl.setControlEnable(false); 
        }

        this.scheduleOnce(() => {
            if (!targetNode.isValid) return;

            if (this.barrelExit) {
                targetNode.worldPosition = this.barrelExit.worldPosition;
            }
            targetNode.active = true;
            
            let rb = targetNode.getComponent(RigidBody2D);
            if (rb) {
                let launchSpeed = 0;
                
                // 1. 判断是主角还是零件，赋予不同速度
                if (isPlayer && playerCtrl) {
                    launchSpeed = playerCtrl.hasBody ? this.speedHeadAndBody : this.speedHeadOnly;
                } else {
                    if (targetNode.name.includes('Body')) launchSpeed = this.speedBodyOnly;
                    else if (targetNode.name.includes('Base')) launchSpeed = this.speedBaseOnly;

                    // 💡 关键修复 2：彻底重写零件的免锁死机制！
                    let mainPlayer = targetNode.parent?.getChildByName('Player') || find("Canvas/Player") || find("Player");
                    if (mainPlayer) {
                        let mainCtrl = mainPlayer.getComponent(PlayerController);
                        if (mainCtrl) {
                            if (targetNode.name.includes('Body')) {
                                mainCtrl.bodyFlyCooldownOver = false;
                                mainCtrl.bodyLockX = null; 
                                
                                // 💡 动态落地检测循环：连续检测到 Y 轴速度为 0，才算真正落地
                                let consecutiveZeroY = 0;
                                let checkBodyLanded = () => {
                                    if (!targetNode.isValid || !mainCtrl.isValid) return;
                                    let rb = targetNode.getComponent(RigidBody2D);
                                    if (rb && Math.abs(rb.linearVelocity.y) < 0.2) {
                                        consecutiveZeroY++;
                                    } else {
                                        consecutiveZeroY = 0; // 一旦有上下运动，重新计数（防止在抛物线最高点误判）
                                    }
                                    
                                    if (consecutiveZeroY >= 2) {
                                        // 连续两次检测都在平地上，说明真落地了，重新上锁！
                                        mainCtrl.bodyFlyCooldownOver = true;
                                        mainCtrl.bodyLockX = targetNode.position.x;
                                    } else {
                                        // 没落地，0.1秒后再测一次
                                        this.scheduleOnce(checkBodyLanded, 0.1);
                                    }
                                };
                                // 零件飞出 0.5 秒后再开始检测，防止出膛瞬间误判
                                this.scheduleOnce(checkBodyLanded, 0.5); 

                            } else if (targetNode.name.includes('Base')) {
                                mainCtrl.baseFlyCooldownOver = false;
                                mainCtrl.baseLockX = null;
                                
                                let consecutiveZeroY = 0;
                                let checkBaseLanded = () => {
                                    if (!targetNode.isValid || !mainCtrl.isValid) return;
                                    let rb = targetNode.getComponent(RigidBody2D);
                                    if (rb && Math.abs(rb.linearVelocity.y) < 0.2) {
                                        consecutiveZeroY++;
                                    } else {
                                        consecutiveZeroY = 0;
                                    }
                                    
                                    if (consecutiveZeroY >= 2) {
                                        mainCtrl.baseFlyCooldownOver = true;
                                        mainCtrl.baseLockX = targetNode.position.x;
                                    } else {
                                        this.scheduleOnce(checkBaseLanded, 0.1);
                                    }
                                };
                                this.scheduleOnce(checkBaseLanded, 0.5);
                            }
                        }
                    }
                }

                // 💡 2. 赋予终极物理速度 (此时赋予的速度绝不会再被别的代码覆盖了)
                let angleRad = this.launchAngle * Math.PI / 180;
                rb.linearVelocity = new Vec2(
                    Math.cos(angleRad) * launchSpeed, 
                    Math.sin(angleRad) * launchSpeed
                );
                
                // 💡 正确的植入位置：只要速度赋予成功，立刻播放开火音效！
                if(AudioManager.instance) AudioManager.instance.playSFX(SoundType.CANNON_FIRE);
            }

            // 💡 主角出膛后 0.5s 恢复控制权
            if (isPlayer && playerCtrl) {
                this.scheduleOnce(() => {
                    // 🚨 修复逻辑死锁：直接无条件恢复控制权！
                    // 如果担心和 WinZone 冲突，后续可以在 PlayerController 里新增一个 isWin 状态进行拦截
                    if (playerCtrl.isValid) {
                        playerCtrl.setControlEnable(true);
                    }
                }, 0.5); 
            }
            
            console.log(`💥 发射！当前炮弹: ${targetNode.name}, 角度: ${this.launchAngle}`);
        }, 0.5);
    }
}