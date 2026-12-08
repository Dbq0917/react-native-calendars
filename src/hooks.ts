import React, {useEffect, useRef, DependencyList} from 'react';

/**
 * This hook avoid calling useEffect on the initial value of his dependency array
 */
export const useDidUpdate = (callback: () => void, dep: DependencyList) => {
  const isMounted = useRef<boolean>(false);

  useEffect(() => {
    if (isMounted.current) {
      callback();
    } else {
      isMounted.current = true;
    }
  }, dep);
};

export const useCombinedRefs = (...refs: React.Ref<any>[]) => {
  const targetRef = React.useRef();

  React.useEffect(() => {
    refs.forEach(ref => {
      if (!ref) {
        return;
      }

      if (typeof ref === 'function') {
        ref(targetRef.current);
      } else {
        // @ts-expect-error
        ref.current = targetRef.current;
      }
    });
  }, [refs]);

  return targetRef;
};

/**
 * Returns a stable callback that always invokes the latest `callback` prop.
 *
 * This lets memoized day cells keep a stable `onPress` identity (so unrelated
 * re-renders do not bust `React.memo`) while guaranteeing that a press calls
 * the most recently passed-in handler instead of a previous frame's closure.
 */
export function useLatestCallback<A extends unknown[], R>(callback: ((...args: A) => R) | undefined) {
  const callbackRef = useRef(callback);
  callbackRef.current = callback;

  return React.useCallback((...args: A): R | undefined => {
    return callbackRef.current?.(...args);
  }, []);
}
