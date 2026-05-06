import { _decorator, Component, Node, Button, sys, director, find } from 'cc';
const { ccclass, property } = _decorator;

@ccclass('GameManager')
export class GameManager extends Component {

    @property(Node) public mainMenuPanel: Node | null = null;
    @property(Node) public levelSelectPanel: Node | null = null;

    // 把关卡 0、1、2 的按钮拖进这个数组里
    @property([Button]) public levelButtons: Button[] = []; 

    // 这个变量如果在编辑器勾选了，说明当前场景是含有主菜单的 Level_0
    @property public isStartMenuMode: boolean = false; 

    start() {
        // 💡 使用 setTimeout 延迟一帧执行，完美避开初始化顺序打架的问题
        setTimeout(() => {
            if (this.isStartMenuMode && this.mainMenuPanel) {
                // Level_0 开局：显示主界面，冻结玩家
                this.mainMenuPanel.active = true;
                this.setPlayerControl(false);
            } else {
                // 其他关卡开局：隐藏主界面，直接可玩
                if (this.mainMenuPanel) this.mainMenuPanel.active = false;
                this.setPlayerControl(true);
            }
            if (this.levelSelectPanel) this.levelSelectPanel.active = false;
        }, 0); 
    }

    // “开始游戏”按钮调用
    public onBtnStartGame() {
        if (this.mainMenuPanel) this.mainMenuPanel.active = false;
        this.setPlayerControl(true);
    }

    // “选择关卡”按钮调用（打开面板并刷新按钮状态）
    public onBtnOpenLevelSelect() {
        if (this.levelSelectPanel) {
            this.levelSelectPanel.active = true;
            this.refreshLevelButtons();
        }
    }

    // 关闭选关面板
    public onBtnCloseLevelSelect() {
        if (this.levelSelectPanel) this.levelSelectPanel.active = false;
    }

    // 💡 核心：读取存档，刷新选关按钮的锁死状态
    public refreshLevelButtons() {
        let maxUnlocked = sys.localStorage.getItem("MaxUnlockedLevel");
        let currentMax = maxUnlocked ? parseInt(maxUnlocked) : 0;

        for (let i = 0; i < this.levelButtons.length; i++) {
            let btn = this.levelButtons[i];
            if (btn) {
                // 如果当前按钮编号 <= 已解锁最大编号，则允许点击，否则锁死（变灰）
                btn.interactable = (i <= currentMax);
            }
        }
    }

    // 选关界面的关卡按钮调用，并传递参数跳转
    public loadLevel(event: Event, customEventData: string) {
        director.resume();
        director.loadScene(customEventData); // customEventData 会传入 "Level_0" 等名字
    }

    // 辅助方法：寻找主角并开关控制
    private setPlayerControl(enable: boolean) {
        let player = find("Player");
        if (player) {
            let ctrl = player.getComponent("PlayerController") as any;
            if (ctrl && ctrl.setControlEnable) {
                ctrl.setControlEnable(enable);
            }
        }
    }
}