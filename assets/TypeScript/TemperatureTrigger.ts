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
    
    // 💡 升级：用 Set 记录当前进入了机关的碰撞体数量
    private activeColliders: Set<Collider2D> = new Set(); 
    private exposureTimer: number = 0;       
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
        console.log(`点击了开启按钮！机关当前运行状态 isMachineOn = ${this.isMachineOn}`);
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

        // 💡 升级：把碰到的碰撞体加入集合
        this.activeColliders.add(otherCollider);
        
        this.currentPlayer = player;
        if (this.interactButton) this.interactButton.active = true;
    }

    onEndContact(selfCollider: Collider2D, otherCollider: Collider2D, contact: IPhysics2DContact | null) {
        if (!otherCollider || !otherCollider.node) return;
        let player = otherCollider.node.getComponent(PlayerController);
        if (!player) return;

        // 💡 升级：把离开的碰撞体从集合中移除
        this.activeColliders.delete(otherCollider);

        // 只有当集合为空（雪人的方形和圆形都彻底离开了），才重置计时！
        if (this.activeColliders.size === 0) {
            this.currentPlayer = null;
            this.exposureTimer = 0; 
            if (this.interactButton) this.interactButton.active = false;
        }
    }

    update(dt: number) {
        // 1. 机器运行倒计时逻辑 (保持不动)
        if (this.isMachineOn) {
            this.machineTimer -= dt;
            if (this.machineTimer <= 0) {
                this.isMachineOn = false;
                this.exposureTimer = 0; 
                this.updateVisual(false);
            }
        }

        // 2. 玩家暴露时间累积逻辑
        // 💡 升级判断：只要集合里有东西，就说明玩家还在里面
        if (this.isMachineOn && this.activeColliders.size > 0 && this.currentPlayer) {
            this.exposureTimer += dt;
            
            if (this.exposureTimer >= 1.0) {
                this.triggerStateChange(this.currentPlayer);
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