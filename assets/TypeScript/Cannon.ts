import { _decorator, Component, Node, BoxCollider2D, Contact2DType, Collider2D, IPhysics2DContact, RigidBody2D, Vec2 } from 'cc';
import { PlayerController } from './PlayerController';
const { ccclass, property } = _decorator;

@ccclass('Cannon')
export class Cannon extends Component {

    @property({ tooltip: "发射力度" })
    public launchForce: number = 50;

    @property({ tooltip: "发射角度 (0度向右，90度向上，180度向左)" })
    public launchAngle: number = 90;

    @property({ tooltip: "发射后玩家恢复控制的延迟时间（秒）" })
    public controlRestoreDelay: number = 0.5;

    start() {
        let collider = this.getComponent(BoxCollider2D);
        if (collider) {
            // 监听物体进入大炮筒的事件
            collider.on(Contact2DType.BEGIN_CONTACT, this.onBeginContact, this);
        }
    }

    onBeginContact(selfCollider: Collider2D, otherCollider: Collider2D, contact: IPhysics2DContact | null) {
        if (!otherCollider || !otherCollider.node) return;

        let targetNode = otherCollider.node;
        let targetRb = targetNode.getComponent(RigidBody2D);

        if (targetRb) {
            // 计算发射方向向量 (角度转弧度)
            let angleRad = this.launchAngle * Math.PI / 180;
            let launchVector = new Vec2(
                Math.cos(angleRad) * this.launchForce,
                Math.sin(angleRad) * this.launchForce
            );

            // 💡 特殊处理：如果是主角（头）被吸入大炮
            let playerCtrl = targetNode.getComponent(PlayerController);
            if (playerCtrl) {
                // 发射期间短暂剥夺玩家的键盘/UI控制权，防止玩家在空中乱动跟大炮惯性对着干
                playerCtrl.setControlEnable(false);

                // 瞬间抹平主角当前的运动速度，防止进入大炮前的残余速度影响发射轨迹
                targetRb.linearVelocity = new Vec2(0, 0);

                // 轰！发射出去
                targetRb.applyLinearImpulseToCenter(launchVector, true);

                // 延迟一段时间后，恢复玩家的控制权
                this.scheduleOnce(() => {
                    if (playerCtrl && playerCtrl.isValid) {
                        playerCtrl.setControlEnable(true);
                    }
                }, this.controlRestoreDelay);

                console.log(`💥 大炮轰飞了雪人核心！角度: ${this.launchAngle}, 力度: ${this.launchForce}`);
            } 
            // 💡 处理情况 2：如果是拆下来的独立零件 (Body 或 Base)
            else if (targetNode.name.includes('Body') || targetNode.name.includes('Base')) {
                // 零件直接抹平速度并轰飞
                targetRb.linearVelocity = new Vec2(0, 0);
                targetRb.applyLinearImpulseToCenter(launchVector, true);

                console.log(`💥 大炮轰飞了雪人零件: ${targetNode.name}`);
            }
        }
    }
}