import { _decorator, Component, Node, Collider2D, Contact2DType, IPhysics2DContact, Enum, Sprite, SpriteFrame } from 'cc';
import { PlayerController, PlayerState } from './PlayerController'; 
const { ccclass, property } = _decorator;

export enum TempType { HEAT, COLD }
export enum TempIntensity { MILD, STRONG }

Enum(TempType);
Enum(TempIntensity);

@ccclass('TemperatureTrigger')
export class TemperatureTrigger extends Component {

    @property({ type: TempType, tooltip: "温度类型" })
    public type: TempType = TempType.HEAT;

    @property({ type: TempIntensity, tooltip: "强度类型" })
    public intensity: TempIntensity = TempIntensity.MILD;

    // ======== 💡 视觉与交互 UI 槽位 ========
    @property(SpriteFrame) public spriteOff: SpriteFrame | null = null; // 关闭状态贴图
    @property(SpriteFrame) public spriteOn: SpriteFrame | null = null;  // 开启状态贴图
    @property(Node) public interactButton: Node | null = null;          // 靠近时显示的交互按钮

    // ======== 💡 核心计时与状态变量 ========
    private isMachineOn: boolean = false;
    private machineTimer: number = 0;        // 机器持续开启的时间倒计时 (3秒)
    
    private playerInZone: boolean = false;
    private exposureTimer: number = 0;       // 玩家在开启机器内的持续暴露时间 (满1秒触发)
    private currentPlayer: PlayerController | null = null;

    start() {
        // 初始状态：按钮隐藏，机器关闭
        if (this.interactButton) {
            this.interactButton.active = false;
            // 绑定交互按钮的点击事件
            this.interactButton.on(Node.EventType.TOUCH_END, this.turnOnMachine, this);
        }
        
        this.updateVisual(false);

        let collider = this.getComponent(Collider2D);
        if (collider) {
            collider.on(Contact2DType.BEGIN_CONTACT, this.onBeginContact, this);
            collider.on(Contact2DType.END_CONTACT, this.onEndContact, this);
        }
    }

    // 💡 玩家按下按钮，启动机器
    turnOnMachine() {
        if (this.isMachineOn) return; // 已经在运行就忽略
        
        console.log("⚡ 机关已开启，持续 3 秒！");
        this.isMachineOn = true;
        this.machineTimer = 3.0; 
        this.updateVisual(true);
    }

    onBeginContact(selfCollider: Collider2D, otherCollider: Collider2D, contact: IPhysics2DContact | null) {
        if (!otherCollider || !otherCollider.node) return;
        let player = otherCollider.node.getComponent(PlayerController);
        if (!player) return; 

        // 玩家进入范围，记录玩家并显示按钮
        this.playerInZone = true;
        this.currentPlayer = player;
        if (this.interactButton) this.interactButton.active = true;
    }

    onEndContact(selfCollider: Collider2D, otherCollider: Collider2D, contact: IPhysics2DContact | null) {
        if (!otherCollider || !otherCollider.node) return;
        let player = otherCollider.node.getComponent(PlayerController);
        if (!player) return;

        // 玩家离开范围，隐藏按钮，打断一切暴露计时
        this.playerInZone = false;
        this.currentPlayer = null;
        this.exposureTimer = 0; 
        if (this.interactButton) this.interactButton.active = false;
    }

    update(dt: number) {
        // 1. 机器运行倒计时逻辑
        if (this.isMachineOn) {
            this.machineTimer -= dt;
            if (this.machineTimer <= 0) {
                // 时间到，机器关闭
                this.isMachineOn = false;
                this.exposureTimer = 0; // 机器关闭，打断加热/制冷
                this.updateVisual(false);
                console.log("🔌 机关时间到，已自动关闭！");
            }
        }

        // 2. 玩家暴露时间累积逻辑 (前提：机器开着 且 玩家在里面)
        if (this.isMachineOn && this.playerInZone && this.currentPlayer) {
            this.exposureTimer += dt;
            
            // 💡 达到 1 秒的物理规律阈值
            if (this.exposureTimer >= 1.0) {
                this.triggerStateChange(this.currentPlayer);
                // 触发后重置，防止同一秒内疯狂触发几十次
                this.exposureTimer = 0; 
            }
        }
    }

    private updateVisual(isOn: boolean) {
        let sprite = this.getComponent(Sprite);
        if (sprite) {
            sprite.spriteFrame = isOn ? this.spriteOn : this.spriteOff;
        }
    }

    // 将原本的逻辑矩阵单独提取为一个函数
    private triggerStateChange(player: PlayerController) {
        let currentState = player.currentState;

        if (this.type === TempType.HEAT) {
            if (this.intensity === TempIntensity.MILD) {
                if (currentState === PlayerState.SOLID) player.changeState(PlayerState.WATER);
            } else if (this.intensity === TempIntensity.STRONG) {
                if (currentState === PlayerState.SOLID || currentState === PlayerState.WATER) player.changeState(PlayerState.GAS);
            }
        } else if (this.type === TempType.COLD) {
            if (this.intensity === TempIntensity.MILD) {
                if (currentState === PlayerState.GAS) player.changeState(PlayerState.WATER);
            } else if (this.intensity === TempIntensity.STRONG) {
                if (currentState === PlayerState.GAS || currentState === PlayerState.WATER) player.changeState(PlayerState.SOLID);
            }
        }
    }
}