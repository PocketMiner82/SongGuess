import { useControllerContext } from "../hooks/RoomControllerHooks";
import { UsernameInputField } from "./player/UsernameInputField";


interface ChooseUsernameContentProps {
  onChoose: () => void;
}

/**
 * Screen component displayed when a user needs to choose a username before joining the room.
 *
 * @param onChoose - Callback function called after the user successfully chooses a username
 * @constructor
 */
export function ChooseUsernameScreen({ onChoose }: ChooseUsernameContentProps) {
  const controller = useControllerContext();

  return (
    <div className="flex items-center justify-center w-full h-full">
      <div className="bg-card-bg rounded-lg p-6 max-w-md mx-4 shadow-xl w-full">
        <h2 className="text-xl font-bold text-default mb-6">
          Room
          {" "}
          {controller.roomID}
        </h2>
        <p className="text-default mb-2">Please choose your username:</p>

        <div className="mb-4">
          <UsernameInputField
            onEnd={(name, spectator) => {
              controller.reconnectWithOptions(name, spectator);
              onChoose();
            }}
            requireEnter={true}
            showButtons={true}
          />
        </div>

        <p className="text-sm text-disabled-text">Tip: You can later click on your username to change it.</p>
      </div>
    </div>
  );
}
