//go:build !windows

package main

func quickAdd(ready func(key string), save func(text string) error) { ready("") }
func setAutostart(on bool) error                                    { return nil }
