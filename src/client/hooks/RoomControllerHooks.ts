import type { CookieGetter, CookieSetter } from "../../types/CookieFunctionTypes";
import { createContext, use, useEffect, useRef, useState } from "react";
import { RoomController } from "../room/RoomController";

/**
 * Custom React hook that provides a {@link RoomController} instance for managing
 * the connection and state of a room.
 *
 * @param host the host used when creating the socket connection.
 * @param roomID The ID of the room to connect to.
 * @param getCookies What cookies are currently set.
 * @param setCookies A function to allow updating cookies.
 * @returns An object containing a `getController` method to access the `RoomController` instance.
 */
export function useRoomController(host: string, roomID: string, getCookies: CookieGetter, setCookies: CookieSetter) {
  // hold the class instance so it persists across renders
  const controllerRef = useRef<RoomController | null>(null);
  const [isReady, setIsReady] = useState<boolean>(false);

  if (!controllerRef.current) {
    controllerRef.current = new RoomController(
      host,
      roomID,
      getCookies,
      setCookies,
      (ready: boolean) => setIsReady(ready),
    );
  }

  useEffect(() => {
    // cleanup logic for when the component unmounts or roomID changes
    return () => {
      controllerRef.current?.destroy();
      controllerRef.current = null;
    };
  }, [roomID]);

  return {
    getController: (): RoomController | null => controllerRef.current,
    // ready if connection is opened
    isReady,
  };
}

/**
 * React context for providing the RoomController instance to child components.
 */
export const RoomContext = createContext<RoomController | null>(null);

/**
 * Custom React hook to access the RoomController from the React context.
 *
 * @returns The RoomController instance.
 * @throws Error if used outside a RoomProvider.
 */
export function useControllerContext() {
  const controller = use(RoomContext);
  if (!controller)
    throw new Error("useControllerContext must be used within RoomProvider");
  return controller;
}

/**
 * Same as {@link useControllerContext} but also may return null if not within RoomProvider.
 */
export function useNullableControllerContext() {
  return use(RoomContext);
}
