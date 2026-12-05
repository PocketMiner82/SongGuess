import type { CSSProperties } from "react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { CookieConsent } from "react-cookie-consent";
import { GamePhase } from "../../shared/game/GamePhase";
import { useControllerContext } from "../hooks/RoomControllerHooks";
import { useRoomControllerMessageTypeListener } from "../hooks/RoomControllerListenerHooks";
import { PING_INTERVAL } from "../room/RoomController";
import { showConfirm } from "../util/DialogOpeners";
import { AudioComponent } from "./audio/AudioComponent";
import { BottomBar } from "./BottomBar";
import { Button } from "./Button";
import { ChooseUsernameScreen } from "./ChooseUsernameScreen";
import { Countdown } from "./Countdown";
import { IngameDisplay } from "./ingame/IngameDisplay";
import { QuestionHeader } from "./ingame/QuestionHeader";
import { LobbyDisplay } from "./lobby/LobbyDisplay";
import { PlayerList } from "./player/PlayerList";
import { ResultsDisplay } from "./results/ResultsDisplay";
import { TopBar } from "./TopBar";


export function RoomDisplay({ hasJoined, setHasJoined }: { hasJoined: boolean; setHasJoined: (val: boolean) => void }) {
  const controller = useControllerContext();

  useRoomControllerMessageTypeListener(controller, "room_state");
  useRoomControllerMessageTypeListener(controller, "round_state");
  useRoomControllerMessageTypeListener(controller, "pong");

  const isRoundResults = controller.state === "ingame"
    && (controller.questionData.roundMsg?.gamePhase ?? GamePhase.PICKING) >= GamePhase.PRE_SHOW_POINTS;

  const [expanded, setExpanded] = useState(false);
  // The mobile sidebar is auto-sized, so pin its height to give flex-grow a fixed starting point.
  const [collapsedHeight, setCollapsedHeight] = useState<number | null>(null);
  const asideRef = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    if (!isRoundResults || expanded) {
      return;
    }

    const aside = asideRef.current;
    if (!aside) {
      return;
    }

    setCollapsedHeight(aside.getBoundingClientRect().height);
    setExpanded(true);
  }, [expanded, hasJoined, isRoundResults]);

  useEffect(() => {
    if (isRoundResults || !expanded) {
      return;
    }

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timeout = window.setTimeout(() => {
      setExpanded(false);
      setCollapsedHeight(null);
    }, reduceMotion ? 0 : 350);
    return () => window.clearTimeout(timeout);
  }, [expanded, isRoundResults]);

  const isGrown = isRoundResults && expanded;

  return (
    <div className="flex flex-col h-screen">
      <CookieConsent location="top" buttonText="I understand" overlay overlayClasses="bg-black/90!">
        This website uses cookies to enhance the user experience. Only technically necessary cookies are used.
      </CookieConsent>

      <TopBar>
        {controller.isHost && controller.state === "ingame" && (
          <Button onClick={async () => {
            const isConfirmed = await showConfirm(
              "Abort Game",
              "Do you really want to abort and send all players to the results screen?",
            );
            if (!isConfirmed)
              return;

            controller.returnTo("results");
          }}
          >
            Abort
          </Button>
        )}
      </TopBar>

      {
        !hasJoined
          ? (
              <ChooseUsernameScreen onChoose={() => setHasJoined(true)} />
            )
          : (
              <>
                <div className="flex flex-1 flex-col-reverse lg:flex-row-reverse overflow-auto">
                  <main
                    aria-hidden={isGrown}
                    className={`flex flex-col transition-[flex-grow,opacity] duration-300 motion-reduce:transition-none ${
                      isGrown
                        ? "grow-0 basis-0 min-w-0 min-h-0 overflow-hidden opacity-0"
                        : "flex-1 lg:min-h-full lg:overflow-auto"
                    }`}
                  >
                    <QuestionHeader />
                    <div className="p-4 flex-1">
                      <LobbyDisplay />
                      <IngameDisplay />
                      <ResultsDisplay />
                    </div>
                  </main>
                  <aside
                    ref={asideRef}
                    style={{ "--collapsed-height": `${collapsedHeight ?? 0}px` } as CSSProperties}
                    className={`flex flex-col p-4 border-border border-b transition-[flex-grow] duration-300 motion-reduce:transition-none lg:basis-sm lg:border-b-0 lg:border-r ${
                      isGrown
                        ? "grow border-b-0 lg:border-r-0"
                        : "grow-0"
                    } ${expanded ? "overflow-hidden" : ""} ${
                      expanded && collapsedHeight !== null
                        ? "max-lg:basis-(--collapsed-height)"
                        : ""
                    }`}
                  >
                    <PlayerList expanded={isGrown} />
                  </aside>
                </div>
                <Countdown />
              </>
            )
      }

      <BottomBar>
        <div className="flex-1 flex justify-start">
          {hasJoined && <AudioComponent />}
        </div>
        {controller.currentPingMs >= 0 && (
          <div className="flex-1 flex justify-end">
            <span>Ping:</span>
            <span className={`ml-1 min-w-12 text-right ${
              controller.currentPingMs > 250
                ? "text-error"
                : controller.currentPingMs > 100
                  ? "text-yellow-500"
                  : "text-success"
            }`}
            >
              {controller.currentPingMs >= PING_INTERVAL
                ? "999+"
                : controller.currentPingMs}
              {" "}
              ms
            </span>
          </div>
        )}
      </BottomBar>
    </div>
  );
}
