import { _decorator, Component, Collider2D, Contact2DType, IPhysics2DContact, find } from 'cc';
import { PlayerController, PlayerState } from './PlayerController';
const { ccclass, property } = _decorator;

@ccclass('StateFilterWall')
export class StateFilterWall extends Component {

    // 💡 神级编辑器面板：直接在 Cocos 面板上打勾决定谁能穿过！
    @property({ tooltip: "允许固态 (冰块) 穿过" })
    public passSolid: boolean = false;

    @property({ tooltip: "允许液态 (水滩) 穿过" })
    public passWater: boolean = true; // 铁栅栏默认水能过

    @property({ tooltip: "允许气态 (蒸汽) 穿过" })
    public passGas: boolean = false;

    start() {
        let collider = this.getComponent(Collider2D);
        if (collider) {
            // 依然使用高级的 PRE_SOLVE 拦截技术
            collider.on(Contact2DType.PRE_SOLVE, this.onPreSolve, this);
        }
    }

    onPreSolve(selfCollider: Collider2D, otherCollider: Collider2D, contact: IPhysics2DContact | null) {
        if (!otherCollider || !otherCollider.node || !contact) return;

        let targetNode = otherCollider.node;

        // 1. 过滤：只管主角和拆卸的零件
        let isMain = targetNode.name === 'Player';
        let isPart = targetNode.name.includes('Body') || targetNode.name.includes('Base');
        if (!isMain && !isPart) return;

        // 2. 寻找主控台，获取精确的物理状态
        let mainPlayer = isMain ? targetNode : (targetNode.parent?.getChildByName('Player') || find("Canvas/Player") || find("Player"));
        if (!mainPlayer) return;

        let mainCtrl = mainPlayer.getComponent(PlayerController);
        if (!mainCtrl) return;

        let currentState = PlayerState.SOLID;
        if (isMain) currentState = mainCtrl.currentState;
        else if (targetNode.name.includes('Body')) currentState = mainCtrl.bodyPartState;
        else if (targetNode.name.includes('Base')) currentState = mainCtrl.basePartState;

        // 💡 3. 核心判定矩阵：根据当前状态和面板配置，决定是否禁用这一帧的碰撞
        if (currentState === PlayerState.SOLID && this.passSolid) {
            contact.disabled = true;
        } else if (currentState === PlayerState.WATER && this.passWater) {
            contact.disabled = true;
        } else if (currentState === PlayerState.GAS && this.passGas) {
            contact.disabled = true;
        }
    }
}