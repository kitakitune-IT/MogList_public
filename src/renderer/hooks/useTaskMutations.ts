/**
 * このファイルは何をするファイルか:
 * 課題の作成・更新・削除・状態変更(完了/未完了の切り替え)を行うための
 * TanStack Queryミューテーションフックをまとめたファイルです。
 *
 * このファイルの中でやっていること:
 * - `useCreateTask()`: 課題を新規登録する(解析結果確認画面の「登録する」で使用)
 * - `useUpdateTask(taskId)`: 課題の内容を更新する(課題詳細画面の編集で使用)
 * - `useDeleteTask()`: 課題を削除する(課題詳細画面の削除ボタンで使用)
 * - `useUpdateTaskStatus()`: 完了/未完了を切り替える
 * - 更新・状態変更は詳細キャッシュを即時更新し、一覧キャッシュを再取得する
 * - 削除は詳細キャッシュを除去し、一覧キャッシュを再取得する
 */

import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query'
import type { CreateTaskInput, TaskStatus, UpdateTaskInput } from '@shared/types/api'
import { notifyMascotEventSafely } from '@renderer/lib/notifyMascotEventSafely'
import {
  createTask,
  deleteTask,
  updateTask,
  updateTaskStatus
} from '@renderer/services/api/taskApi'
import { queryKeys } from './queryKeys'

/** 課題を新規作成するミューテーション */
export function useCreateTask() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: CreateTaskInput) => createTask(input),
    onSuccess: async () => {
      // 作成が成功したら、課題一覧のキャッシュを古いものとしてマークし、再取得させる
      await invalidateTaskLists(queryClient)
      // もぐたの表情(タスク数に応じたtier)を、次のポーリングを待たず即座に更新させる
      notifyMascotEventSafely('tasks-updated')
    }
  })
}

/** 指定したtaskIdの課題を更新するミューテーション */
export function useUpdateTask(taskId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: UpdateTaskInput) => updateTask(taskId, input),
    onSuccess: async (task) => {
      queryClient.setQueryData(queryKeys.task(taskId), task)
      await invalidateTaskLists(queryClient)
    }
  })
}

/** 課題を削除するミューテーション */
export function useDeleteTask() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (taskId: string) => deleteTask(taskId),
    onSuccess: async (_data, taskId) => {
      queryClient.removeQueries({ queryKey: queryKeys.task(taskId), exact: true })
      await invalidateTaskLists(queryClient)
      notifyMascotEventSafely('tasks-updated')
    }
  })
}

/** 課題の完了/未完了状態を切り替えるミューテーション */
export function useUpdateTaskStatus() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ taskId, status }: { taskId: string; status: TaskStatus }) =>
      updateTaskStatus(taskId, status),
    onSuccess: async (task, variables) => {
      // 詳細を即時更新し、条件ごとの一覧だけを再取得する
      queryClient.setQueryData(queryKeys.task(variables.taskId), task)
      await invalidateTaskLists(queryClient)
      // 完了/未完了の切り替えでタスク数が変わるため、もぐたの表情を即座に更新させる
      notifyMascotEventSafely('tasks-updated')
    }
  })
}

/** 詳細キャッシュを巻き込まず、条件ごとの一覧キャッシュだけを無効化する。 */
function invalidateTaskLists(queryClient: QueryClient): Promise<void> {
  return queryClient.invalidateQueries({
    predicate: (query) => query.queryKey[0] === 'tasks' && query.queryKey[1] !== 'detail'
  })
}
